use std::{
    collections::BTreeMap,
    fs::{self, File},
    io,
    path::Path,
    str::FromStr,
    sync::Arc,
};

use axum::{
    body::Bytes,
    extract::{Multipart, Path as AxumPath, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64_STANDARD};
use pumpkin_util::{Difficulty, GameMode};
use serde::{Deserialize, Serialize};
use tracing::{error, warn};
use zip::ZipArchive;

use crate::{
    opanel::OPanel,
    save::{LEVEL_DATA_FILE, LOCAL_HARDCORE_FILE, Save, SaveEdit, SaveError, SaveSnapshot},
    utils::{
        file::{is_safe_file_name, random_temporary_path},
        upload::{UploadError, save_field},
    },
    web::{
        controller::control::EmptyPayload,
        response::{ApiError, ApiResponse},
    },
};

#[derive(Debug, Serialize)]
struct SavesPayload {
    saves: Vec<SavePayload>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SavePayload {
    name: String,
    display_name: String,
    path: String,
    size: u64,
    is_running: bool,
    is_current: bool,
    default_game_mode: String,
    difficulty: String,
    is_difficulty_locked: bool,
    is_hardcore: bool,
    datapacks: BTreeMap<String, bool>,
}

impl From<SaveSnapshot> for SavePayload {
    fn from(snapshot: SaveSnapshot) -> Self {
        Self {
            name: snapshot.name,
            display_name: BASE64_STANDARD.encode(snapshot.display_name),
            path: snapshot.path,
            size: snapshot.size,
            is_running: snapshot.is_running,
            is_current: snapshot.is_current,
            default_game_mode: snapshot.game_mode.name().to_string(),
            difficulty: snapshot.difficulty.name().to_string(),
            is_difficulty_locked: snapshot.difficulty_locked,
            is_hardcore: snapshot.hardcore,
            datapacks: snapshot.datapacks,
        }
    }
}

#[derive(Debug, Serialize)]
struct DownloadPayload {
    download: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveEditRequest {
    display_name: String,
    default_game_mode: String,
    difficulty: String,
    is_difficulty_locked: bool,
    is_hardcore: bool,
}

#[derive(Debug, Deserialize)]
pub(super) struct DatapackQuery {
    datapack: Option<String>,
    enabled: Option<String>,
}

#[derive(Debug, thiserror::Error)]
enum ArchiveError {
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Zip(#[from] zip::result::ZipError),
    #[error("archive contains an unsafe path")]
    UnsafePath,
    #[error("save name conflict")]
    Conflict,
    #[error("archive does not contain a valid save")]
    InvalidSave,
}

pub(super) async fn get_saves(State(opanel): State<Arc<OPanel>>) -> Response {
    let server = Arc::clone(&opanel.context().server);
    let mut saves = match Save::list(Arc::clone(&server)).await {
        Ok(saves) => saves,
        Err(error) => return save_error("failed to scan saves", error),
    };

    if saves.is_empty() {
        if let Err(error) = server.save_all().await {
            warn!(%error, "failed to save Pumpkin worlds before retrying save discovery");
        }
        saves = match Save::list(server).await {
            Ok(saves) => saves,
            Err(error) => return save_error("failed to scan saves", error),
        };
    }

    ApiResponse::ok(SavesPayload {
        saves: saves.into_iter().map(SavePayload::from).collect(),
    })
    .into_response()
}

pub(super) async fn download_save(
    State(opanel): State<Arc<OPanel>>,
    AxumPath(save_name): AxumPath<String>,
) -> Response {
    let save = match open_save(&opanel, &save_name).await {
        Ok(save) => save,
        Err(error) => return save_error("failed to open save", error),
    };
    let temporary_directory = std::env::temp_dir().join("opanel");
    if let Err(error) = tokio::fs::create_dir_all(&temporary_directory).await {
        return internal_error("failed to create the temporary directory", error);
    }
    let archive_path = match random_temporary_path(&temporary_directory, "zip") {
        Ok(path) => path,
        Err(error) => return internal_error("failed to create an archive name", error),
    };
    if let Err(error) = save.archive_to(&archive_path).await {
        let _ = tokio::fs::remove_file(&archive_path).await;
        return save_error("failed to archive save", error);
    }

    let download = match opanel
        .downloads()
        .register_path(archive_path.clone(), true)
        .await
    {
        Ok(download) => download,
        Err(error) => {
            let _ = tokio::fs::remove_file(&archive_path).await;
            return internal_error("failed to register save download", error);
        }
    };
    ApiResponse::ok(DownloadPayload { download }).into_response()
}

pub(super) async fn upload_save(
    State(_opanel): State<Arc<OPanel>>,
    multipart: Multipart,
) -> Response {
    upload_save_to(
        Path::new("."),
        &std::env::temp_dir().join("opanel"),
        multipart,
    )
    .await
}

async fn upload_save_to(
    root: &Path,
    temporary_directory: &Path,
    mut multipart: Multipart,
) -> Response {
    if let Err(error) = tokio::fs::create_dir_all(temporary_directory).await {
        return internal_error("failed to create the temporary directory", error);
    }

    while let Some(field) = match multipart.next_field().await {
        Ok(field) => field,
        Err(error) => return bad_request(error.to_string()),
    } {
        if field.name() != Some("file") {
            continue;
        }
        let Some(file_name) = field.file_name().map(ToOwned::to_owned) else {
            return bad_request("Illegal save file name.");
        };
        let Some(save_name) = file_name.strip_suffix(".zip") else {
            return bad_request("Save file should be a zip.");
        };
        if !is_safe_file_name(&file_name) || !is_safe_file_name(save_name) {
            return bad_request("Illegal save file name.");
        }
        let save_name = save_name.to_string();
        let target = root.join(&save_name);
        if target.exists() {
            return ApiError::new(StatusCode::CONFLICT, "Save name conflict.").into_response();
        }

        let upload = match save_field(field, temporary_directory).await {
            Ok(upload) => upload,
            Err(UploadError::Multipart(error)) => return bad_request(error.to_string()),
            Err(UploadError::Io(error)) => {
                return internal_error("failed to write the uploaded archive", error);
            }
        };
        if upload.size == 0 {
            return bad_request("File is missing.");
        }

        let guard = crate::save::lock_save(&save_name).await;
        let result = tokio::task::spawn_blocking(move || {
            let _guard = guard;
            extract_save_archive(upload.path(), &target)
        })
        .await;
        return match result {
            Ok(Ok(())) => ApiResponse::ok(EmptyPayload {}).into_response(),
            Ok(Err(ArchiveError::Conflict)) => {
                ApiError::new(StatusCode::CONFLICT, "Save name conflict.").into_response()
            }
            Ok(Err(ArchiveError::UnsafePath | ArchiveError::Zip(_))) => ApiError::new(
                StatusCode::FORBIDDEN,
                "Invalid save file, zip slip detected.",
            )
            .into_response(),
            Ok(Err(ArchiveError::InvalidSave)) => bad_request("Invalid save file."),
            Ok(Err(error)) => internal_error("failed to extract the uploaded save", error),
            Err(error) => internal_error("save extraction task failed", error),
        };
    }

    bad_request("File is missing.")
}

pub(super) async fn edit_save(
    State(opanel): State<Arc<OPanel>>,
    AxumPath(save_name): AxumPath<String>,
    body: Bytes,
) -> Response {
    let save = match open_save(&opanel, &save_name).await {
        Ok(save) => save,
        Err(error) => return save_error("failed to open save", error),
    };
    let request: SaveEditRequest = match serde_json::from_slice(&body) {
        Ok(request) => request,
        Err(error) => return bad_request(error.to_string()),
    };
    let display_name_bytes = match BASE64_STANDARD.decode(request.display_name) {
        Ok(display_name) => display_name,
        Err(error) => return bad_request(format!("Invalid display name: {error}")),
    };
    let display_name = match String::from_utf8(display_name_bytes) {
        Ok(display_name) => display_name,
        Err(error) => return bad_request(format!("Invalid display name: {error}")),
    };
    let game_mode = match GameMode::from_str(&request.default_game_mode) {
        Ok(game_mode) => game_mode,
        Err(_) => return bad_request("Invalid default game mode."),
    };
    let difficulty = match Difficulty::from_str(&request.difficulty) {
        Ok(difficulty) => difficulty,
        Err(_) => return bad_request("Invalid difficulty."),
    };
    let edit = SaveEdit::new(
        display_name,
        game_mode,
        difficulty,
        request.is_difficulty_locked,
        request.is_hardcore,
    );

    match save.apply_edit(edit).await {
        Ok(()) => ApiResponse::ok(EmptyPayload {}).into_response(),
        Err(error) => save_error("failed to edit save", error),
    }
}

pub(super) async fn toggle_save_datapack(
    State(opanel): State<Arc<OPanel>>,
    AxumPath(save_name): AxumPath<String>,
    Query(query): Query<DatapackQuery>,
) -> Response {
    let save = match open_save(&opanel, &save_name).await {
        Ok(save) => save,
        Err(error) => return save_error("failed to open save", error),
    };
    let (Some(datapack), Some(enabled)) = (query.datapack, query.enabled) else {
        return bad_request("Datapack id or status is missing.");
    };
    if datapack == "vanilla" {
        return ApiError::new(StatusCode::FORBIDDEN, "Cannot toggle vanilla datapack.")
            .into_response();
    }
    let enable = enabled == "1";

    match save.toggle_datapack(datapack, enable).await {
        Ok(()) => ApiResponse::ok(EmptyPayload {}).into_response(),
        Err(error) => save_error("failed to toggle save datapack", error),
    }
}

pub(super) async fn delete_save(
    State(opanel): State<Arc<OPanel>>,
    AxumPath(save_name): AxumPath<String>,
) -> Response {
    let save = match open_save(&opanel, &save_name).await {
        Ok(save) => save,
        Err(error) => return save_error("failed to open save", error),
    };
    match save.delete().await {
        Ok(()) => ApiResponse::ok(EmptyPayload {}).into_response(),
        Err(error) => save_error("failed to delete save", error),
    }
}

async fn open_save(opanel: &OPanel, save_name: &str) -> Result<Save, SaveError> {
    Save::open(Arc::clone(&opanel.context().server), save_name).await
}

fn extract_save_archive(archive_path: &Path, target: &Path) -> Result<(), ArchiveError> {
    match fs::create_dir(target) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
            return Err(ArchiveError::Conflict);
        }
        Err(error) => return Err(error.into()),
    }
    let result = extract_save_archive_inner(archive_path, target);
    if result.is_err() {
        let _ = fs::remove_dir_all(target);
    }
    result
}

// Merge a wrapper child into a name that already exists at the root, like the Java importer.
fn merge_into(source: &Path, destination: &Path) -> io::Result<()> {
    if !source.is_dir() {
        // Java lets a wrapped file replace an empty directory of the same name.
        if destination.is_dir() {
            fs::remove_dir(destination)?;
        }
        fs::copy(source, destination)?;
        return Ok(());
    }
    // List the children before moving them, since modifying a directory while reading it is unspecified
    let children: Vec<_> = fs::read_dir(source)?.collect::<Result<_, _>>()?;
    // An outer file keeps its place when the wrapper only holds an empty directory of that name
    if destination.exists() && !destination.is_dir() && children.is_empty() {
        return Ok(());
    }
    fs::create_dir_all(destination)?;
    for entry in children {
        let path = entry.path();
        let target = destination.join(entry.file_name());
        if target.exists() {
            merge_into(&path, &target)?;
        } else {
            fs::rename(&path, &target)?;
        }
    }
    Ok(())
}

fn extract_save_archive_inner(archive_path: &Path, target: &Path) -> Result<(), ArchiveError> {
    let mut archive = ZipArchive::new(File::open(archive_path)?)?;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index)?;
        let enclosed = entry.enclosed_name().ok_or(ArchiveError::UnsafePath)?;
        if enclosed
            .components()
            .any(|part| part.as_os_str().eq_ignore_ascii_case(LOCAL_HARDCORE_FILE))
        {
            continue;
        }
        let output_path = target.join(enclosed);
        if entry.is_dir() {
            fs::create_dir_all(&output_path)?;
            continue;
        }
        if let Some(parent) = output_path.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut output = File::create(output_path)?;
        std::io::copy(&mut entry, &mut output)?;
    }

    if !target.join(LEVEL_DATA_FILE).is_file() {
        // The wrapped save folder can be named anything, so locate it by its level.dat file
        let mut nested = None;
        for entry in fs::read_dir(target)? {
            let path = entry?.path();
            if !path.join(LEVEL_DATA_FILE).is_file() {
                continue;
            }
            if nested.is_some() {
                return Err(ArchiveError::InvalidSave);
            }
            nested = Some(path);
        }
        let Some(nested) = nested else {
            return Err(ArchiveError::InvalidSave);
        };
        // Move the wrapper aside so a child cannot be renamed onto its own parent
        let aside = random_temporary_path(target, "wrapped")?;
        fs::rename(nested, &aside)?;
        // List the children before moving them, since modifying a directory while reading it is unspecified
        let children: Vec<_> = fs::read_dir(&aside)?.collect::<Result<_, _>>()?;
        for entry in children {
            let destination = target.join(entry.file_name());
            if destination.exists() {
                merge_into(&entry.path(), &destination)?;
            } else {
                fs::rename(entry.path(), destination)?;
            }
        }
        fs::remove_dir_all(aside)?;
    }
    if !target.join(LEVEL_DATA_FILE).is_file() {
        return Err(ArchiveError::InvalidSave);
    }
    Ok(())
}

fn save_error(context: &str, error: SaveError) -> Response {
    match error {
        SaveError::InvalidName => bad_request("Illegal save name."),
        SaveError::NotFound => {
            ApiError::new(StatusCode::NOT_FOUND, "Cannot find the specified save.").into_response()
        }
        SaveError::ActiveSave => {
            ApiError::new(StatusCode::FORBIDDEN, "You cannot delete current save.").into_response()
        }
        error => internal_error(context, error),
    }
}

fn bad_request(message: impl Into<String>) -> Response {
    ApiError::new(StatusCode::BAD_REQUEST, message).into_response()
}

fn internal_error(context: &str, error: impl std::fmt::Display) -> Response {
    error!(%error, %context);
    ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, error.to_string()).into_response()
}

#[cfg(test)]
mod tests {
    use std::{
        future::{Future, poll_fn},
        io::{Cursor, Write},
        path::PathBuf,
        task::Poll,
        time::Duration,
    };

    use axum::{
        body::{Body, to_bytes},
        extract::FromRequest,
        http::Request,
    };
    use tokio::{sync::OwnedMutexGuard, time::timeout};
    use zip::{ZipWriter, write::SimpleFileOptions};

    use super::*;

    fn temporary_directory(label: &str) -> PathBuf {
        let path = random_temporary_path(&std::env::temp_dir(), label).unwrap();
        fs::create_dir_all(&path).unwrap();
        path
    }

    fn archive(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
        for &(name, contents) in entries {
            writer
                .start_file(name, SimpleFileOptions::default())
                .unwrap();
            writer.write_all(contents).unwrap();
        }
        writer.finish().unwrap().into_inner()
    }

    async fn upload_multipart(save_name: &str, contents: &[u8]) -> Multipart {
        let mut body = format!(
            "--test\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{save_name}.zip\"\r\n\r\n",
        )
        .into_bytes();
        body.extend_from_slice(contents);
        body.extend_from_slice(b"\r\n--test--\r\n");
        let request = Request::post("/saves/upload")
            .header("content-type", "multipart/form-data; boundary=test")
            .body(Body::from(body))
            .unwrap();
        Multipart::from_request(request, &()).await.unwrap()
    }

    #[tokio::test]
    async fn cancelling_upload_waiting_for_the_same_save_removes_the_temporary_archive() {
        let directory = temporary_directory("cancel-upload");
        let temporary = directory.join("uploads");
        let save_name = directory.file_name().unwrap().to_str().unwrap();
        let contents = archive(&[(LEVEL_DATA_FILE, b"level data")]);
        let multipart = upload_multipart(save_name, &contents).await;
        let mut guard = Some(crate::save::lock_save(save_name).await);
        let lock = Arc::clone(OwnedMutexGuard::mutex(guard.as_ref().unwrap()));
        let mut upload = Box::pin(upload_save_to(&directory, &temporary, multipart));

        timeout(
            Duration::from_secs(5),
            poll_fn(|cx| {
                assert!(upload.as_mut().poll(cx).is_pending());
                drop(guard.take());
                // Tokio reserves the released lock for an already queued upload.
                match Arc::clone(&lock).try_lock_owned() {
                    Ok(acquired) => {
                        guard = Some(acquired);
                        Poll::Pending
                    }
                    Err(_) => Poll::Ready(()),
                }
            }),
        )
        .await
        .expect("upload should queue for its save lock");
        let files: Vec<_> = fs::read_dir(&temporary)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .collect();
        assert_eq!(files.len(), 1);
        assert_eq!(fs::read(&files[0]).unwrap(), contents);

        drop(upload);

        assert!(fs::read_dir(&temporary).unwrap().next().is_none());
        assert!(!directory.join(save_name).exists());
        drop(lock.try_lock_owned().unwrap());
        fs::remove_dir_all(directory).unwrap();
    }

    #[tokio::test]
    async fn upload_completes_while_configuration_and_another_save_are_locked() {
        let directory = temporary_directory("independent-upload");
        let temporary = directory.join("uploads");
        let save_name = directory.file_name().unwrap().to_str().unwrap();
        let contents = archive(&[(LEVEL_DATA_FILE, b"level data")]);
        let multipart = upload_multipart(save_name, &contents).await;
        let _save_guard = crate::save::lock_save(&format!("{save_name}-busy")).await;
        let _configuration_guard = crate::utils::pumpkin_config::WRITE_LOCK.lock().await;

        let response = timeout(
            Duration::from_secs(5),
            upload_save_to(&directory, &temporary, multipart),
        )
        .await
        .expect("an unrelated save upload must not wait for the configuration lock");

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            fs::read(directory.join(save_name).join(LEVEL_DATA_FILE)).unwrap(),
            b"level data"
        );
        assert!(fs::read_dir(&temporary).unwrap().next().is_none());
        fs::remove_dir_all(directory).unwrap();
    }

    #[tokio::test]
    async fn upload_cleans_up_temporary_archives_after_success_and_rejection() {
        let directory = temporary_directory("upload-results");
        let temporary = directory.join("uploads");
        for (name, contents, status, message) in [
            (
                "valid",
                archive(&[
                    (LEVEL_DATA_FILE, b"level data"),
                    (LOCAL_HARDCORE_FILE, b"true"),
                ]),
                StatusCode::OK,
                "",
            ),
            (
                "invalid-zip",
                b"not a zip".to_vec(),
                StatusCode::FORBIDDEN,
                "Invalid save file, zip slip detected.",
            ),
            (
                "unsafe-zip",
                archive(&[("../outside.txt", b"unsafe")]),
                StatusCode::FORBIDDEN,
                "Invalid save file, zip slip detected.",
            ),
            (
                "invalid-save",
                archive(&[("notes.txt", b"not a save")]),
                StatusCode::BAD_REQUEST,
                "Invalid save file.",
            ),
            (
                "empty",
                Vec::new(),
                StatusCode::BAD_REQUEST,
                "File is missing.",
            ),
        ] {
            let response = upload_save_to(
                &directory,
                &temporary,
                upload_multipart(name, &contents).await,
            )
            .await;

            assert_eq!(response.status(), status, "{name}");
            let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
            assert_eq!(
                serde_json::from_slice::<serde_json::Value>(&body).unwrap(),
                serde_json::json!({"code": status.as_u16(), "error": message})
            );
            let target = directory.join(name);
            if status == StatusCode::OK {
                assert_eq!(
                    fs::read(target.join(LEVEL_DATA_FILE)).unwrap(),
                    b"level data"
                );
                assert!(!target.join(LOCAL_HARDCORE_FILE).exists());
            } else {
                assert!(!target.exists());
            }
            assert!(fs::read_dir(&temporary).unwrap().next().is_none());
        }
        assert!(!directory.join("outside.txt").exists());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn extraction_accepts_an_archive_with_a_nested_save_folder() {
        let directory = temporary_directory("archive-target");
        let archive_path = directory.join("world.zip");
        let mut writer = ZipWriter::new(File::create(&archive_path).unwrap());
        writer
            .start_file("world/level.dat", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"level data").unwrap();
        writer
            .start_file("world/notes.txt", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"hello").unwrap();
        writer
            .start_file(
                format!("world/{LOCAL_HARDCORE_FILE}"),
                SimpleFileOptions::default(),
            )
            .unwrap();
        writer.write_all(b"true").unwrap();
        writer.finish().unwrap();
        let target = directory.join("world");

        extract_save_archive(&archive_path, &target).unwrap();

        assert!(target.join(LEVEL_DATA_FILE).is_file());
        assert!(!target.join(LOCAL_HARDCORE_FILE).exists());
        assert_eq!(
            fs::read_to_string(target.join("notes.txt")).unwrap(),
            "hello"
        );
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn extraction_rejects_zip_slip_and_removes_partial_target() {
        let directory = temporary_directory("zip-slip");
        let archive_path = directory.join("unsafe.zip");
        let mut writer = ZipWriter::new(File::create(&archive_path).unwrap());
        writer
            .start_file("../outside.txt", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"unsafe").unwrap();
        writer.finish().unwrap();
        let target = directory.join("world");

        let error = extract_save_archive(&archive_path, &target).unwrap_err();

        assert!(matches!(error, ArchiveError::UnsafePath));
        assert!(!target.exists());
        assert!(!directory.join("outside.txt").exists());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn extraction_accepts_a_wrapped_save_named_differently_from_the_archive() {
        let directory = temporary_directory("archive-renamed");
        let archive_path = directory.join("world_2026-12-09_10-00-00.zip");
        let mut writer = ZipWriter::new(File::create(&archive_path).unwrap());
        writer
            .start_file("world/level.dat", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"level data").unwrap();
        writer
            .start_file("world/notes.txt", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"hello").unwrap();
        writer.finish().unwrap();
        let target = directory.join("world_2026-12-09_10-00-00");

        extract_save_archive(&archive_path, &target).unwrap();

        assert!(target.join(LEVEL_DATA_FILE).is_file());
        assert_eq!(
            fs::read_to_string(target.join("notes.txt")).unwrap(),
            "hello"
        );
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn extraction_accepts_a_wrapper_sharing_a_name_with_a_child() {
        let directory = temporary_directory("archive-shared-name");
        let archive_path = directory.join("region_2026-12-09_10-00-00.zip");
        let mut writer = ZipWriter::new(File::create(&archive_path).unwrap());
        writer
            .start_file("region/level.dat", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"level data").unwrap();
        writer
            .start_file("region/region/r.0.0.mca", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"region data").unwrap();
        writer.finish().unwrap();
        let target = directory.join("region_2026-12-09_10-00-00");

        extract_save_archive(&archive_path, &target).unwrap();

        assert!(target.join(LEVEL_DATA_FILE).is_file());
        assert_eq!(
            fs::read_to_string(target.join("region/r.0.0.mca")).unwrap(),
            "region data"
        );
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn extraction_merges_a_wrapper_child_into_an_existing_directory() {
        let directory = temporary_directory("archive-merged-name");
        let archive_path = directory.join("world.zip");
        let mut writer = ZipWriter::new(File::create(&archive_path).unwrap());
        writer
            .start_file("region/r.0.0.mca", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"root data").unwrap();
        writer
            .start_file("notes.txt", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"root notes").unwrap();
        writer
            .start_file("world/level.dat", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"level data").unwrap();
        writer
            .start_file("world/region/r.1.1.mca", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"wrapped data").unwrap();
        writer
            .start_file("world/notes.txt", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"wrapped notes").unwrap();
        writer.finish().unwrap();
        let target = directory.join("world");

        extract_save_archive(&archive_path, &target).unwrap();

        assert!(target.join(LEVEL_DATA_FILE).is_file());
        assert_eq!(
            fs::read_to_string(target.join("region/r.0.0.mca")).unwrap(),
            "root data"
        );
        assert_eq!(
            fs::read_to_string(target.join("region/r.1.1.mca")).unwrap(),
            "wrapped data"
        );
        assert_eq!(
            fs::read_to_string(target.join("notes.txt")).unwrap(),
            "wrapped notes"
        );
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn extraction_keeps_an_outer_file_over_an_empty_wrapped_directory() {
        let directory = temporary_directory("archive-empty-wrapped-directory");
        let archive_path = directory.join("world.zip");
        let mut writer = ZipWriter::new(File::create(&archive_path).unwrap());
        writer
            .start_file("notes", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"outer notes").unwrap();
        writer
            .start_file("world/level.dat", SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"level data").unwrap();
        writer
            .add_directory("world/notes/", SimpleFileOptions::default())
            .unwrap();
        writer.finish().unwrap();
        let target = directory.join("world");

        extract_save_archive(&archive_path, &target).unwrap();

        assert!(target.join(LEVEL_DATA_FILE).is_file());
        assert_eq!(
            fs::read_to_string(target.join("notes")).unwrap(),
            "outer notes"
        );
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn extraction_rejects_an_archive_with_multiple_wrapped_saves() {
        let directory = temporary_directory("archive-ambiguous");
        let archive_path = directory.join("world.zip");
        let mut writer = ZipWriter::new(File::create(&archive_path).unwrap());
        for name in ["world/level.dat", "world_nether/level.dat"] {
            writer
                .start_file(name, SimpleFileOptions::default())
                .unwrap();
            writer.write_all(b"level data").unwrap();
        }
        writer.finish().unwrap();
        let target = directory.join("world");

        let error = extract_save_archive(&archive_path, &target).unwrap_err();

        assert!(matches!(error, ArchiveError::InvalidSave));
        assert!(!target.exists());
        fs::remove_dir_all(directory).unwrap();
    }
}

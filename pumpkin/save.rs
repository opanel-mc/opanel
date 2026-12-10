use std::{
    collections::BTreeMap,
    fs::{self, File},
    io,
    path::{Component, Path, PathBuf},
    str::FromStr,
    sync::{Arc, Weak},
};

use pumpkin::{data::datapack::DatapackManager, server::Server};
use pumpkin_nbt::{
    compound::NbtCompound,
    nbt_compress::{read_gzip_compound_tag, write_gzip_compound_tag},
    tag::NbtTag,
};
use pumpkin_util::{Difficulty, GameMode};
use thiserror::Error;
use tokio::sync::{Mutex, OwnedMutexGuard};
use toml_edit::{DocumentMut, Item, Value, value};
use tracing::warn;
use zip::{ZipWriter, write::SimpleFileOptions};

use crate::utils::{
    file::{absolute_path_string, is_safe_file_name},
    pumpkin_config,
};

pub(crate) const LEVEL_DATA_FILE: &str = "level.dat";
pub(crate) const LOCAL_HARDCORE_FILE: &str = ".opanel-pumpkin-hardcore";
const LEVEL_DATA_STAGING: &str = ".opanel-level-dat";

static SAVE_LOCKS: Mutex<BTreeMap<String, Weak<Mutex<()>>>> = Mutex::const_new(BTreeMap::new());

// Acquire the save lock before the configuration lock, never while holding it.
pub(crate) async fn lock_save(name: &str) -> OwnedMutexGuard<()> {
    let key = save_lock_key(name).await;
    let lock = {
        let mut locks = SAVE_LOCKS.lock().await;
        locks.retain(|_, lock| lock.strong_count() > 0);
        if let Some(lock) = locks.get(&key).and_then(Weak::upgrade) {
            lock
        } else {
            let lock = Arc::new(Mutex::new(()));
            locks.insert(key, Arc::downgrade(&lock));
            lock
        }
    };
    lock.lock_owned().await
}

// Names the filesystem resolves to one directory must share a lock, so key it by the
// resolved directory and fall back to the parent plus name while the save is new.
async fn save_lock_key(name: &str) -> String {
    let path = Path::new(name);
    let resolved = match tokio::fs::canonicalize(path).await {
        Ok(path) => path,
        Err(_) => {
            let parent = match path.parent() {
                Some(parent) if !parent.as_os_str().is_empty() => parent,
                _ => Path::new("."),
            };
            let mut resolved = tokio::fs::canonicalize(parent)
                .await
                .unwrap_or_else(|_| parent.to_path_buf());
            let name = path.file_name().unwrap_or_default().to_string_lossy();
            resolved.push(if cfg!(windows) {
                name.trim_end_matches(['.', ' '])
            } else {
                name.as_ref()
            });
            resolved
        }
    };
    let key = resolved.to_string_lossy();
    if cfg!(any(windows, target_os = "macos")) {
        key.to_lowercase()
    } else {
        key.into_owned()
    }
}

// Lock keys only serialize operations, so compare resolved directories to tell saves apart.
// A name that does not exist cannot be the directory of an existing save.
async fn is_same_save_directory(left: &str, right: &str) -> io::Result<bool> {
    let left = match tokio::fs::canonicalize(left).await {
        Ok(path) => path,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error),
    };
    let right = match tokio::fs::canonicalize(right).await {
        Ok(path) => path,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error),
    };
    if left == right {
        return Ok(true);
    }
    Ok(same_file_fallback(&left, &right).await)
}

// A resolved path may keep the requested case on macOS, so fall back to file identity.
#[cfg(unix)]
fn same_file_metadata(left: &fs::Metadata, right: &fs::Metadata) -> bool {
    use std::os::unix::fs::MetadataExt;
    left.dev() == right.dev() && left.ino() == right.ino()
}

// Windows canonicalization already resolves the on-disk name, so the paths are comparable.
#[cfg(not(unix))]
fn same_file_metadata(_: &fs::Metadata, _: &fs::Metadata) -> bool {
    false
}

#[cfg(unix)]
async fn same_file_fallback(left: &Path, right: &Path) -> bool {
    let (Ok(left), Ok(right)) = (
        tokio::fs::metadata(left).await,
        tokio::fs::metadata(right).await,
    ) else {
        return false;
    };
    same_file_metadata(&left, &right)
}

#[cfg(not(unix))]
async fn same_file_fallback(_: &Path, _: &Path) -> bool {
    false
}

// The list snapshot and the edit form read these from blocking contexts.
fn same_save_directory_blocking(left: &str, right: &str) -> bool {
    let (Ok(left), Ok(right)) = (fs::canonicalize(left), fs::canonicalize(right)) else {
        return false;
    };
    if left == right {
        return true;
    }
    let (Ok(left), Ok(right)) = (fs::metadata(left), fs::metadata(right)) else {
        return false;
    };
    same_file_metadata(&left, &right)
}

async fn same_save_directory(left: &str, right: &str) -> bool {
    is_same_save_directory(left, right).await.unwrap_or(false)
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct SaveSettings {
    pub(crate) game_mode: GameMode,
    pub(crate) difficulty: Difficulty,
    pub(crate) difficulty_locked: bool,
    pub(crate) hardcore: bool,
}

impl SaveSettings {
    pub(crate) fn from_server(server: &Server) -> Self {
        Self {
            game_mode: server.basic_config.default_gamemode,
            difficulty: server.basic_config.default_difficulty,
            difficulty_locked: server.level_info.load().difficulty_locked,
            hardcore: server.basic_config.hardcore,
        }
    }

    fn normalized(
        game_mode: GameMode,
        difficulty: Difficulty,
        difficulty_locked: bool,
        hardcore: bool,
    ) -> Self {
        if hardcore {
            Self {
                game_mode: GameMode::Survival,
                difficulty: Difficulty::Hard,
                difficulty_locked: true,
                hardcore: true,
            }
        } else {
            Self {
                game_mode,
                difficulty,
                difficulty_locked,
                hardcore: false,
            }
        }
    }
}

#[derive(Clone, Debug)]
pub(crate) struct SaveEdit {
    display_name: String,
    settings: SaveSettings,
    submitted: SaveSettings,
}

impl SaveEdit {
    pub(crate) fn new(
        display_name: String,
        game_mode: GameMode,
        difficulty: Difficulty,
        difficulty_locked: bool,
        hardcore: bool,
    ) -> Self {
        Self {
            display_name,
            settings: SaveSettings::normalized(game_mode, difficulty, difficulty_locked, hardcore),
            submitted: SaveSettings {
                game_mode,
                difficulty,
                difficulty_locked,
                hardcore,
            },
        }
    }
}

#[derive(Debug)]
pub(crate) struct SaveSnapshot {
    pub(crate) name: String,
    pub(crate) display_name: String,
    pub(crate) path: String,
    pub(crate) size: u64,
    pub(crate) is_running: bool,
    pub(crate) is_current: bool,
    pub(crate) game_mode: GameMode,
    pub(crate) difficulty: Difficulty,
    pub(crate) difficulty_locked: bool,
    pub(crate) hardcore: bool,
    pub(crate) datapacks: BTreeMap<String, bool>,
}

#[derive(Debug, Error)]
pub(crate) enum SaveError {
    #[error("illegal save name")]
    InvalidName,
    #[error("cannot find the specified save")]
    NotFound,
    #[error("cannot delete the running or configured save")]
    ActiveSave,
    #[error("invalid level.dat: {0}")]
    InvalidLevelData(String),
    #[error("Pumpkin server operation failed: {0}")]
    Server(String),
    #[error("Pumpkin datapack reload failed: {0}")]
    Datapack(String),
    #[error(transparent)]
    Io(#[from] io::Error),
    #[error(transparent)]
    Zip(#[from] zip::result::ZipError),
    #[error(transparent)]
    Task(#[from] tokio::task::JoinError),
}

#[derive(Clone)]
pub(crate) struct Save {
    server: Arc<Server>,
    name: String,
    path: PathBuf,
    current_name: Arc<str>,
    fallback: SaveSettings,
}

impl Save {
    pub(crate) async fn open(server: Arc<Server>, name: &str) -> Result<Self, SaveError> {
        if !is_safe_file_name(name) {
            return Err(SaveError::InvalidName);
        }
        let name = name.to_string();
        let path_name = name.clone();
        let path = tokio::task::spawn_blocking(move || validate_save_path(&path_name)).await??;
        let configuration = SaveConfiguration::read(&server).await?;
        Ok(Self::new(server, name, path, configuration))
    }

    pub(crate) async fn list(server: Arc<Server>) -> Result<Vec<SaveSnapshot>, SaveError> {
        let configuration = SaveConfiguration::read(&server).await?;
        tokio::task::spawn_blocking(move || {
            let mut saves = Vec::new();
            for entry in fs::read_dir(".")? {
                let entry = entry?;
                let path = entry.path();
                let file_type = entry.file_type()?;
                if !file_type.is_dir()
                    || file_type.is_symlink()
                    || !path.join(LEVEL_DATA_FILE).is_file()
                {
                    continue;
                }
                let Some(name) = entry.file_name().to_str().map(ToOwned::to_owned) else {
                    continue;
                };
                let save = Self::new(server.clone(), name, path, configuration.clone());
                saves.push(save.snapshot()?);
            }
            saves.sort_by(|left, right| left.name.cmp(&right.name));
            Ok(saves)
        })
        .await?
    }

    fn new(
        server: Arc<Server>,
        name: String,
        path: PathBuf,
        configuration: SaveConfiguration,
    ) -> Self {
        Self {
            server,
            name,
            path,
            current_name: configuration.current_name,
            fallback: configuration.settings,
        }
    }

    pub(crate) fn name(&self) -> &str {
        &self.name
    }

    pub(crate) fn path(&self) -> &Path {
        &self.path
    }

    pub(crate) fn is_running(&self) -> bool {
        same_save_directory_blocking(&self.server.basic_config.default_level_name, self.name())
    }

    pub(crate) fn is_current(&self) -> bool {
        same_save_directory_blocking(&self.current_name, self.name())
    }

    pub(crate) fn snapshot(&self) -> Result<SaveSnapshot, SaveError> {
        let metadata = read_save_metadata(self.path(), self.fallback)?;
        let is_running = self.is_running();
        let is_current = self.is_current();
        let settings = self.resolved_settings(&metadata, is_running, is_current);
        Ok(SaveSnapshot {
            name: self.name.clone(),
            display_name: metadata.display_name,
            path: absolute_path_string(self.path())?,
            size: directory_size(self.path())?,
            is_running,
            is_current,
            game_mode: settings.game_mode,
            difficulty: settings.difficulty,
            difficulty_locked: settings.difficulty_locked,
            hardcore: settings.hardcore,
            datapacks: metadata.datapacks,
        })
    }

    fn resolved_settings(
        &self,
        metadata: &SaveMetadata,
        is_running: bool,
        is_current: bool,
    ) -> SaveSettings {
        let runtime = if is_running {
            let level_info = self.server.level_info.load();
            Some((level_info.difficulty, level_info.difficulty_locked))
        } else {
            None
        };
        resolve_save_settings(
            metadata,
            runtime,
            is_current.then_some(self.fallback.hardcore),
        )
    }

    fn settings_sync(&self) -> Result<SaveSettings, SaveError> {
        let metadata = read_save_metadata(self.path(), self.fallback)?;
        Ok(self.resolved_settings(&metadata, self.is_running(), self.is_current()))
    }

    pub(crate) async fn apply_edit(&self, edit: SaveEdit) -> Result<(), SaveError> {
        let save_guard = lock_save(self.name()).await;
        let is_running =
            same_save_directory(&self.server.basic_config.default_level_name, self.name()).await;
        if is_running {
            self.server
                .save_all()
                .await
                .map_err(|error| SaveError::Server(error.to_string()))?;
        }

        let config_guard = pumpkin_config::WRITE_LOCK.lock().await;
        let configuration = SaveConfiguration::read(&self.server).await?;
        let is_configured = same_save_directory(&configuration.current_name, self.name()).await;
        let path = self.path.clone();
        let settings = edit.settings;
        let submitted = edit.submitted;
        // Read the current state before writing anything, so the display-name-only check sees
        // the same values the form was prefilled from.
        let (shown, name_only) = tokio::task::spawn_blocking({
            let save = self.clone();
            move || {
                // The form is prefilled from the resolved settings, so keep them to tell a real
                // change from a display-name-only edit.
                let shown = save.settings_sync()?;
                Ok::<_, SaveError>((shown, is_name_only(submitted, shown)))
            }
        })
        .await??;

        // Update the startup configuration first: a failure here then leaves the save untouched,
        // so retrying the same request can still write it.
        if is_configured && !name_only {
            update_save_configuration(None, settings).await?;
        }

        let (_save_guard, _config_guard) = tokio::task::spawn_blocking(move || {
            // The form is prefilled from level.dat when the marker is damaged, so saving it
            // would persist that fallback. The configured save shows the configuration value.
            if !is_configured && !name_only {
                read_local_hardcore(&path)?;
            }
            edit_save_metadata(&path, &edit, !is_running, name_only)?;
            Ok::<_, SaveError>((save_guard, config_guard))
        })
        .await??;

        if is_running && !name_only {
            // Apply the normalized settings when the admin changed the difficulty or the lock.
            // A stale form can still carry an outdated hardcore value, which must not touch the
            // running server on its own.
            if submitted.difficulty != shown.difficulty
                || submitted.difficulty_locked != shown.difficulty_locked
            {
                let level_info = self.server.level_info.load();
                let difficulty_changed = level_info.difficulty != settings.difficulty;
                let difficulty_lock_changed =
                    level_info.difficulty_locked != settings.difficulty_locked;
                drop(level_info);

                if difficulty_changed {
                    self.server.set_difficulty(settings.difficulty, true);
                }
                if difficulty_lock_changed {
                    self.server
                        .set_difficulty_locked(settings.difficulty_locked);
                }
            }
        }
        Ok(())
    }

    pub(crate) async fn set_current(&self) -> Result<(), SaveError> {
        let save_guard = lock_save(self.name()).await;
        let config_guard = pumpkin_config::WRITE_LOCK.lock().await;
        let configuration = SaveConfiguration::read(&self.server).await?;
        if same_save_directory(&configuration.current_name, self.name()).await {
            return Ok(());
        }
        let mut save = self.clone();
        save.current_name = configuration.current_name;
        save.fallback = configuration.settings;
        let (_save_guard, _config_guard, settings) = tokio::task::spawn_blocking(move || {
            // Switching persists this value, so keep this strict read instead of the tolerant
            // read inside settings_sync, which could fall back if the file changes in between.
            let local = read_local_hardcore(save.path())?;
            let mut settings = save.settings_sync()?;
            if let Some(hardcore) = local {
                settings.hardcore = hardcore;
            }
            preserve_local_hardcore(&save.current_name, save.fallback.hardcore)?;
            Ok::<_, SaveError>((save_guard, config_guard, settings))
        })
        .await??;
        update_save_configuration(Some(self.name()), settings).await
    }

    pub(crate) async fn archive_to(&self, target: &Path) -> Result<(), SaveError> {
        let save_guard = lock_save(self.name()).await;
        if same_save_directory(&self.server.basic_config.default_level_name, self.name()).await {
            self.server
                .save_all()
                .await
                .map_err(|error| SaveError::Server(error.to_string()))?;
        }
        let config_guard = pumpkin_config::WRITE_LOCK.lock().await;
        let configuration = SaveConfiguration::read(&self.server).await?;
        let configured = is_same_save_directory(&configuration.current_name, self.name())
            .await?
            .then_some(configuration.settings.hardcore);
        let source = self.path.clone();
        let target = target.to_path_buf();
        tokio::task::spawn_blocking(move || {
            let _save_guard = save_guard;
            let root_data = archive_level_data(&source, configured)?;
            drop(config_guard);
            create_save_archive(&source, &target, root_data.as_deref())
        })
        .await?
    }

    pub(crate) async fn toggle_datapack(
        &self,
        datapack: String,
        enable: bool,
    ) -> Result<(), SaveError> {
        let path = self.path.clone();
        let guard = lock_save(self.name()).await;
        let metadata_datapack = datapack.clone();
        let (_guard, changed) = tokio::task::spawn_blocking(move || {
            let changed = toggle_datapack_metadata(&path, &metadata_datapack, enable)?;
            Ok::<_, SaveError>((guard, changed))
        })
        .await??;

        if changed
            && same_save_directory(&self.server.basic_config.default_level_name, self.name()).await
        {
            let mut level_info = (**self.server.level_info.load()).clone();
            let source = if enable {
                &mut level_info.data_packs.disabled
            } else {
                &mut level_info.data_packs.enabled
            };
            source.retain(|entry| entry != &datapack);
            let target = if enable {
                &mut level_info.data_packs.enabled
            } else {
                &mut level_info.data_packs.disabled
            };
            if !target.contains(&datapack) {
                target.push(datapack);
            }
            self.server.level_info.store(Arc::new(level_info));
            DatapackManager::reload(&self.server).map_err(SaveError::Datapack)?;
        }
        Ok(())
    }

    pub(crate) async fn delete(self) -> Result<(), SaveError> {
        let save_guard = lock_save(self.name()).await;
        let config_guard = pumpkin_config::WRITE_LOCK.lock().await;
        let configuration = SaveConfiguration::read(&self.server).await?;
        // Deleting is destructive, so refuse unless both names are known to be other saves.
        let running =
            is_same_save_directory(&self.server.basic_config.default_level_name, self.name()).await;
        let configured = is_same_save_directory(&configuration.current_name, self.name()).await;
        if !matches!(running, Ok(false)) || !matches!(configured, Ok(false)) {
            return Err(SaveError::ActiveSave);
        }
        drop(config_guard);
        tokio::task::spawn_blocking(move || {
            let _save_guard = save_guard;
            fs::remove_dir_all(self.path)
        })
        .await??;
        Ok(())
    }
}

#[derive(Clone)]
struct SaveConfiguration {
    current_name: Arc<str>,
    settings: SaveSettings,
}

impl SaveConfiguration {
    async fn read(server: &Server) -> Result<Self, SaveError> {
        let fallback = SaveSettings::from_server(server);
        let contents = pumpkin_config::read_to_string().await?;
        parse_save_configuration(&contents, &server.basic_config.default_level_name, fallback)
    }
}

#[derive(Debug)]
struct SaveMetadata {
    display_name: String,
    game_mode: GameMode,
    difficulty: Difficulty,
    difficulty_locked: bool,
    hardcore: bool,
    datapacks: BTreeMap<String, bool>,
}

fn resolve_save_settings(
    metadata: &SaveMetadata,
    runtime: Option<(Difficulty, bool)>,
    configured_hardcore: Option<bool>,
) -> SaveSettings {
    let (difficulty, difficulty_locked) =
        runtime.unwrap_or((metadata.difficulty, metadata.difficulty_locked));
    SaveSettings {
        game_mode: metadata.game_mode,
        difficulty,
        difficulty_locked,
        hardcore: configured_hardcore.unwrap_or(metadata.hardcore),
    }
}

fn parse_save_configuration(
    contents: &str,
    running_name: &str,
    fallback: SaveSettings,
) -> Result<SaveConfiguration, SaveError> {
    let document = pumpkin_config::parse(contents)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    let current_name = document
        .get("default_level_name")
        .and_then(Item::as_str)
        .unwrap_or(running_name);
    let game_mode = document
        .get("default_gamemode")
        .and_then(Item::as_str)
        .and_then(parse_config_game_mode)
        .unwrap_or(fallback.game_mode);
    let difficulty = document
        .get("default_difficulty")
        .and_then(Item::as_str)
        .and_then(parse_config_difficulty)
        .unwrap_or(fallback.difficulty);
    let hardcore = document
        .get("hardcore")
        .and_then(Item::as_bool)
        .unwrap_or(fallback.hardcore);
    Ok(SaveConfiguration {
        current_name: Arc::from(current_name),
        settings: SaveSettings {
            game_mode,
            difficulty,
            difficulty_locked: fallback.difficulty_locked,
            hardcore,
        },
    })
}

fn validate_save_path(save_name: &str) -> Result<PathBuf, SaveError> {
    if !is_safe_file_name(save_name) {
        return Err(SaveError::InvalidName);
    }
    let path = PathBuf::from(save_name);
    let valid = fs::symlink_metadata(&path)
        .map(|metadata| metadata.is_dir() && !metadata.file_type().is_symlink())
        .unwrap_or(false)
        && path.join(LEVEL_DATA_FILE).is_file();
    if !valid {
        return Err(SaveError::NotFound);
    }
    Ok(path)
}

fn read_save_metadata(path: &Path, fallback: SaveSettings) -> Result<SaveMetadata, SaveError> {
    let root = read_level_data(path)?;
    let data = root
        .get_compound("Data")
        .ok_or_else(|| SaveError::InvalidLevelData("missing the Data compound".to_string()))?;
    let display_name = data
        .get_string("LevelName")
        .map(ToOwned::to_owned)
        .or_else(|| path.file_name()?.to_str().map(ToOwned::to_owned))
        .unwrap_or_default();
    let game_mode = data
        .get_int("GameType")
        .and_then(|value| GameMode::try_from(value).ok())
        .unwrap_or(fallback.game_mode);
    let modern_difficulty = data.get_compound("difficulty_settings");
    let difficulty = modern_difficulty
        .and_then(|settings| settings.get_string("difficulty"))
        .and_then(|value| Difficulty::from_str(value).ok())
        .or_else(|| {
            data.get_byte("Difficulty")
                .and_then(|value| difficulty_from_id(value).ok())
        })
        .unwrap_or(fallback.difficulty);
    let difficulty_locked = modern_difficulty
        .and_then(|settings| settings.get_bool("locked"))
        .or_else(|| data.get_bool("DifficultyLocked"))
        .unwrap_or(fallback.difficulty_locked);
    // Pumpkin rewrites difficulty_settings.hardcore to false on world saves.
    // A damaged marker must not fail the save list; switching and exporting reject it instead.
    let hardcore = match read_local_hardcore(path) {
        Ok(hardcore) => hardcore,
        Err(error) => {
            warn!(%error, path = %path.display(), "ignoring unreadable local hardcore setting");
            None
        }
    }
    .or_else(|| modern_difficulty.and_then(|settings| settings.get_bool("hardcore")))
    .or_else(|| data.get_bool("hardcore"))
    .unwrap_or(fallback.hardcore);
    let mut datapacks = BTreeMap::new();
    if let Some(packs) = data.get_compound("DataPacks") {
        for datapack in strings_from_nbt(packs.get_list("Disabled")) {
            datapacks.insert(datapack, false);
        }
        for datapack in strings_from_nbt(packs.get_list("Enabled")) {
            datapacks.insert(datapack, true);
        }
    }
    Ok(SaveMetadata {
        display_name,
        game_mode,
        difficulty,
        difficulty_locked,
        hardcore,
        datapacks,
    })
}

fn read_local_hardcore(path: &Path) -> io::Result<Option<bool>> {
    match fs::read_to_string(path.join(LOCAL_HARDCORE_FILE)) {
        Ok(value) => match value.trim() {
            "true" => Ok(Some(true)),
            "false" => Ok(Some(false)),
            _ => Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "invalid local hardcore setting",
            )),
        },
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn is_name_only(submitted: SaveSettings, shown: SaveSettings) -> bool {
    submitted.game_mode == shown.game_mode
        && submitted.difficulty == shown.difficulty
        && submitted.difficulty_locked == shown.difficulty_locked
        && submitted.hardcore == shown.hardcore
}

fn normalized_save_name(name: &str) -> Option<String> {
    let mut normalized = PathBuf::new();
    for component in Path::new(name).components() {
        match component {
            Component::Normal(part) => normalized.push(part),
            Component::CurDir => {}
            _ => return None,
        }
    }
    normalized.into_os_string().into_string().ok()
}

fn preserve_local_hardcore(name: &str, hardcore: bool) -> Result<(), SaveError> {
    // The configured name may be written as `./world` or point at a directory symlink, so
    // resolve it before writing the marker.
    let Some(name) = normalized_save_name(name) else {
        return Ok(());
    };
    if !is_safe_file_name(&name) {
        return Ok(());
    }
    let path = match fs::canonicalize(&name) {
        Ok(path) => path,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.into()),
    };
    if !path.join(LEVEL_DATA_FILE).is_file() {
        return Ok(());
    }
    Ok(write_local_hardcore(&path, hardcore)?)
}

pub(crate) async fn replace_save_configuration(
    server: &Server,
    contents: String,
) -> Result<(), SaveError> {
    let next = parse_save_configuration(
        contents.as_str(),
        &server.basic_config.default_level_name,
        SaveSettings::from_server(server),
    )?;
    let config_guard = pumpkin_config::WRITE_LOCK.lock().await;
    if let Ok(previous) = SaveConfiguration::read(server).await
        && previous.current_name == next.current_name
    {
        pumpkin_config::write(contents).await?;
        return Ok(());
    }
    drop(config_guard);

    let save_guard = lock_save(&next.current_name).await;
    let config_guard = pumpkin_config::WRITE_LOCK.lock().await;
    let (_save_guard, _config_guard) = match SaveConfiguration::read(server).await {
        Ok(previous) if previous.current_name != next.current_name => {
            // Names that resolve to one directory share a marker, so there is nothing to preserve.
            if same_save_directory(&previous.current_name, &next.current_name).await {
                (save_guard, config_guard)
            } else {
                tokio::task::spawn_blocking(move || {
                    preserve_local_hardcore(&previous.current_name, previous.settings.hardcore)?;
                    Ok::<_, SaveError>((save_guard, config_guard))
                })
                .await??
            }
        }
        Ok(_) => (save_guard, config_guard),
        Err(SaveError::Io(error))
            if matches!(
                error.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::InvalidData
            ) =>
        {
            (save_guard, config_guard)
        }
        Err(error) => return Err(error),
    };
    pumpkin_config::write(contents).await?;
    Ok(())
}

// Staging files need an OPanel-specific name so exports can exclude only our own files.
fn staging_path(directory: &Path, prefix: &str) -> io::Result<PathBuf> {
    let mut random = [0; 8];
    getrandom::fill(&mut random).map_err(|error| io::Error::other(error.to_string()))?;
    let suffix = u64::from_ne_bytes(random);
    Ok(directory.join(format!("{prefix}.{suffix:016x}.tmp")))
}

// A staged copy inherits the original permissions, and Windows refuses to delete a read-only file.
fn remove_staged(path: &Path) {
    if fs::remove_file(path).is_ok() {
        return;
    }
    clear_readonly(path);
    let _ = fs::remove_file(path);
}

#[cfg(windows)]
#[allow(clippy::permissions_set_readonly_false)]
fn clear_readonly(path: &Path) {
    let Ok(metadata) = fs::metadata(path) else {
        return;
    };
    let mut permissions = metadata.permissions();
    permissions.set_readonly(false);
    let _ = fs::set_permissions(path, permissions);
}

#[cfg(not(windows))]
fn clear_readonly(_: &Path) {}

fn write_local_hardcore(path: &Path, hardcore: bool) -> io::Result<()> {
    let temporary = staging_path(path, LOCAL_HARDCORE_FILE)?;
    let result = fs::write(&temporary, hardcore.to_string())
        .and_then(|()| fs::rename(&temporary, path.join(LOCAL_HARDCORE_FILE)));
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result
}

fn rollback_local_hardcore(path: &Path, previous: &io::Result<Option<bool>>) {
    let rollback = match previous {
        Ok(Some(hardcore)) => write_local_hardcore(path, *hardcore),
        // A missing or unreadable marker cannot be restored, so drop the new one
        Ok(None) | Err(_) => fs::remove_file(path.join(LOCAL_HARDCORE_FILE)),
    };
    if let Err(rollback_error) = rollback {
        warn!(%rollback_error, path = %path.display(), "failed to roll back the local hardcore setting");
    }
}

fn edit_save_metadata(
    path: &Path,
    edit: &SaveEdit,
    write_difficulty_settings: bool,
    name_only: bool,
) -> Result<(), SaveError> {
    let mut root = read_level_data(path)?;
    let data = data_compound_mut(&mut root)?;
    data.put_string("LevelName", edit.display_name.clone());
    if !name_only {
        data.put_int("GameType", edit.settings.game_mode as i32);
        let mut modern = data
            .get_compound("difficulty_settings")
            .cloned()
            .unwrap_or_default();
        if write_difficulty_settings {
            data.put_byte("Difficulty", edit.settings.difficulty as i8);
            data.put_bool("DifficultyLocked", edit.settings.difficulty_locked);
            modern.put_string("difficulty", edit.settings.difficulty.name().to_string());
            modern.put_bool("locked", edit.settings.difficulty_locked);
        }
        data.put_bool("hardcore", edit.settings.hardcore);
        modern.put_bool("hardcore", edit.settings.hardcore);
        data.put_compound("difficulty_settings", modern);
    }
    // Stage both updates, then replace the marker first and level.dat last, so a failed edit
    // leaves the files as they were unless the rollback itself fails.
    let previous = read_local_hardcore(path);
    // Replace the file the reader opens, so a `level.dat` symlink keeps pointing at its target.
    let level_data = fs::canonicalize(path.join(LEVEL_DATA_FILE))?;
    let permissions = fs::metadata(&level_data)?.permissions();
    // Stage next to the resolved file so the replace stays on one filesystem.
    let staged = staging_path(level_data.parent().unwrap_or(path), LEVEL_DATA_STAGING)?;
    let file = match File::create(&staged) {
        Ok(file) => Some(file),
        // The target directory may not allow new files, so fall back to writing in place.
        Err(error) if error.kind() == io::ErrorKind::PermissionDenied => None,
        Err(error) => return Err(error.into()),
    };
    let Some(file) = file else {
        // In-place fallback for a writable link target whose directory cannot hold a staged copy.
        // It is not atomic: the target is truncated before the new content is written.
        if !name_only {
            write_local_hardcore(path, edit.settings.hardcore)?;
        }
        let target = match File::create(&level_data) {
            Ok(file) => file,
            Err(error) => {
                if !name_only {
                    rollback_local_hardcore(path, &previous);
                }
                return Err(error.into());
            }
        };
        return match write_gzip_compound_tag(root, target) {
            Ok(()) => Ok(()),
            Err(error) => {
                if !name_only {
                    rollback_local_hardcore(path, &previous);
                }
                Err(SaveError::InvalidLevelData(error.to_string()))
            }
        };
    };
    // Keep the original permissions, and apply them before writing so the staged copy never
    // becomes more readable than the file it replaces.
    if let Err(error) = fs::set_permissions(&staged, permissions) {
        remove_staged(&staged);
        return Err(error.into());
    }
    if let Err(error) = write_gzip_compound_tag(root, file) {
        remove_staged(&staged);
        return Err(SaveError::InvalidLevelData(error.to_string()));
    }
    if !name_only && let Err(error) = write_local_hardcore(path, edit.settings.hardcore) {
        remove_staged(&staged);
        return Err(error.into());
    }
    if let Err(error) = fs::rename(&staged, &level_data) {
        if !name_only {
            rollback_local_hardcore(path, &previous);
        }
        remove_staged(&staged);
        return Err(error.into());
    }
    Ok(())
}

fn toggle_datapack_metadata(path: &Path, datapack: &str, enable: bool) -> Result<bool, SaveError> {
    let mut root = read_level_data(path)?;
    let data = data_compound_mut(&mut root)?;
    let mut packs = data.get_compound("DataPacks").cloned().unwrap_or_default();
    let mut enabled = strings_from_nbt(packs.get_list("Enabled"));
    let mut disabled = strings_from_nbt(packs.get_list("Disabled"));
    let exists = enabled.iter().any(|entry| entry == datapack)
        || disabled.iter().any(|entry| entry == datapack);
    if !exists {
        return Ok(false);
    }
    let already_enabled = enabled.iter().any(|entry| entry == datapack);
    if already_enabled == enable {
        return Ok(false);
    }
    enabled.retain(|entry| entry != datapack);
    disabled.retain(|entry| entry != datapack);
    if enable {
        enabled.push(datapack.to_string());
    } else {
        disabled.push(datapack.to_string());
    }
    packs.put_list("Enabled", strings_to_nbt(&enabled));
    packs.put_list("Disabled", strings_to_nbt(&disabled));
    data.put_compound("DataPacks", packs);
    write_level_data(path, root)?;
    Ok(true)
}

fn read_level_data(path: &Path) -> Result<NbtCompound, SaveError> {
    let file = File::open(path.join(LEVEL_DATA_FILE))?;
    read_gzip_compound_tag(file).map_err(|error| SaveError::InvalidLevelData(error.to_string()))
}

fn write_level_data(path: &Path, root: NbtCompound) -> Result<(), SaveError> {
    let file = File::create(path.join(LEVEL_DATA_FILE))?;
    write_gzip_compound_tag(root, file)
        .map_err(|error| SaveError::InvalidLevelData(error.to_string()))
}

fn data_compound_mut(root: &mut NbtCompound) -> Result<&mut NbtCompound, SaveError> {
    match root.child_tags.get_mut("Data") {
        Some(NbtTag::Compound(data)) => Ok(data),
        _ => Err(SaveError::InvalidLevelData(
            "missing the Data compound".to_string(),
        )),
    }
}

fn strings_from_nbt(tags: Option<&[NbtTag]>) -> Vec<String> {
    tags.unwrap_or_default()
        .iter()
        .filter_map(|tag| tag.extract_string().map(ToOwned::to_owned))
        .collect()
}

fn strings_to_nbt(values: &[String]) -> Vec<NbtTag> {
    values
        .iter()
        .map(|value| NbtTag::from(value.as_str()))
        .collect()
}

fn difficulty_from_id(value: i8) -> Result<Difficulty, ()> {
    match value {
        0 => Ok(Difficulty::Peaceful),
        1 => Ok(Difficulty::Easy),
        2 => Ok(Difficulty::Normal),
        3 => Ok(Difficulty::Hard),
        _ => Err(()),
    }
}

fn directory_size(path: &Path) -> io::Result<u64> {
    let mut size = 0;
    for entry in fs::read_dir(path)? {
        let entry = entry?;
        let metadata = fs::symlink_metadata(entry.path())?;
        if metadata.file_type().is_symlink() {
            continue;
        }
        if metadata.is_dir() {
            size += directory_size(&entry.path())?;
        } else if metadata.is_file() {
            size += metadata.len();
        }
    }
    Ok(size)
}

fn archive_level_data(
    source: &Path,
    configured: Option<bool>,
) -> Result<Option<Vec<u8>>, SaveError> {
    let hardcore = match configured {
        Some(value) => Some(value),
        None => read_local_hardcore(source)?,
    };
    let Some(hardcore) = hardcore else {
        return Ok(None);
    };
    let mut root = read_level_data(source)?;
    let data = data_compound_mut(&mut root)?;
    data.put_bool("hardcore", hardcore);
    if let Some(mut modern) = data.get_compound("difficulty_settings").cloned() {
        modern.put_bool("hardcore", hardcore);
        data.put_compound("difficulty_settings", modern);
    }
    let mut bytes = Vec::new();
    write_gzip_compound_tag(root, &mut bytes)
        .map_err(|error| SaveError::InvalidLevelData(error.to_string()))?;
    Ok(Some(bytes))
}

fn create_save_archive(
    source: &Path,
    target: &Path,
    root_data: Option<&[u8]>,
) -> Result<(), SaveError> {
    let root_name = source
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| SaveError::InvalidLevelData("invalid save directory name".to_string()))?;
    let file = File::create(target)?;
    let mut writer = ZipWriter::new(file);
    add_directory_to_archive(&mut writer, source, root_name, root_data)?;
    writer.finish()?;
    Ok(())
}

fn add_directory_to_archive(
    writer: &mut ZipWriter<File>,
    directory: &Path,
    archive_prefix: &str,
    root_data: Option<&[u8]>,
) -> Result<(), SaveError> {
    let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let entries: Vec<_> = fs::read_dir(directory)?.collect::<Result<_, _>>()?;
    // Replace only the entry that holds the file the snapshot was read from: an exactly
    // spelled `level.dat`, an entry with the same resolved path, or the only case variant
    // when no exact entry exists.
    let mut exact_entry = false;
    let mut variants = 0;
    let mut read_path = None;
    if root_data.is_some() {
        for entry in &entries {
            let file_name = entry.file_name();
            let Some(name) = file_name.to_str() else {
                continue;
            };
            if name == LEVEL_DATA_FILE {
                exact_entry = true;
            }
            if name.eq_ignore_ascii_case(LEVEL_DATA_FILE)
                && entry.file_type().is_ok_and(|kind| kind.is_file())
            {
                variants += 1;
            }
        }
        read_path = fs::canonicalize(directory.join(LEVEL_DATA_FILE)).ok();
    }
    for entry in entries {
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        if name.ends_with("session.lock")
            || name.eq_ignore_ascii_case(LOCAL_HARDCORE_FILE)
            || name.starts_with(".opanel-") && name.ends_with(".tmp")
        {
            continue;
        }
        let metadata = fs::symlink_metadata(entry.path())?;
        if metadata.file_type().is_symlink() {
            continue;
        }
        let archive_name = format!("{archive_prefix}/{name}");
        if metadata.is_dir() {
            writer.add_directory(format!("{archive_name}/"), options)?;
            add_directory_to_archive(writer, &entry.path(), &archive_name, None)?;
        } else if metadata.is_file() {
            writer.start_file(archive_name, options)?;
            let is_level_data = if !name.eq_ignore_ascii_case(LEVEL_DATA_FILE) {
                false
            } else if name == LEVEL_DATA_FILE {
                true
            } else {
                let same_path =
                    read_path.is_some() && fs::canonicalize(entry.path()).ok() == read_path;
                same_path || read_path.is_some() && !exact_entry && variants == 1
            };
            if is_level_data && let Some(bytes) = root_data {
                io::copy(&mut io::Cursor::new(bytes), writer)?;
                continue;
            }
            let mut input = File::open(entry.path())?;
            io::copy(&mut input, writer)?;
        }
    }
    Ok(())
}

async fn update_save_configuration(
    save_name: Option<&str>,
    settings: SaveSettings,
) -> Result<(), SaveError> {
    let contents = pumpkin_config::read_to_string().await?;
    let mut document = pumpkin_config::parse(&contents)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    set_save_configuration(&mut document, save_name, settings);
    pumpkin_config::write(document.to_string()).await?;
    Ok(())
}

fn set_save_configuration(
    document: &mut DocumentMut,
    save_name: Option<&str>,
    settings: SaveSettings,
) {
    if let Some(save_name) = save_name {
        set_toml_value(document, "default_level_name", Value::from(save_name));
    }
    set_toml_value(
        document,
        "default_gamemode",
        Value::from(settings.game_mode.to_str()),
    );
    let difficulty = match settings.difficulty {
        Difficulty::Peaceful => "Peaceful",
        Difficulty::Easy => "Easy",
        Difficulty::Normal => "Normal",
        Difficulty::Hard => "Hard",
    };
    set_toml_value(document, "default_difficulty", Value::from(difficulty));
    set_toml_value(document, "hardcore", Value::from(settings.hardcore));
}

fn parse_config_game_mode(value: &str) -> Option<GameMode> {
    GameMode::from_str(&value.to_ascii_lowercase()).ok()
}

fn parse_config_difficulty(value: &str) -> Option<Difficulty> {
    Difficulty::from_str(&value.to_ascii_lowercase()).ok()
}

fn set_toml_value(document: &mut DocumentMut, key: &str, new_value: Value) {
    let item = document
        .as_table_mut()
        .entry(key)
        .or_insert_with(|| value(new_value.clone()));
    let decor = item.as_value().map(|old_value| old_value.decor().clone());
    *item = Item::Value(new_value);
    if let (Some(decor), Some(value)) = (decor, item.as_value_mut()) {
        *value.decor_mut() = decor;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::utils::file::random_temporary_path;

    fn temporary_directory(label: &str) -> PathBuf {
        let path = random_temporary_path(&std::env::temp_dir(), label).unwrap();
        fs::create_dir_all(&path).unwrap();
        path
    }

    fn write_test_level_data(path: &Path) {
        fs::create_dir_all(path).unwrap();
        let mut data = NbtCompound::new();
        data.put_string("LevelName", "Original".to_string());
        data.put_int("GameType", GameMode::Creative as i32);
        data.put_byte("Difficulty", Difficulty::Easy as i8);
        data.put_bool("DifficultyLocked", false);
        data.put_bool("hardcore", false);
        data.put_long("UnknownField", 42);
        let mut packs = NbtCompound::new();
        packs.put_list(
            "Enabled",
            vec![NbtTag::from("vanilla"), NbtTag::from("file/example")],
        );
        packs.put_list("Disabled", vec![NbtTag::from("file/disabled")]);
        data.put_compound("DataPacks", packs);
        let mut root = NbtCompound::new();
        root.put_compound("Data", data);
        write_gzip_compound_tag(root, File::create(path.join(LEVEL_DATA_FILE)).unwrap()).unwrap();
    }

    #[tokio::test]
    async fn save_locks_isolate_saves() {
        let first = lock_save("save-lock-first").await;
        let second = tokio::time::timeout(
            std::time::Duration::from_secs(5),
            lock_save("save-lock-second"),
        )
        .await
        .unwrap();
        drop((first, second));
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn save_locks_share_resolved_directory_aliases() {
        let directory = temporary_directory("save-lock-alias");
        let source = directory.join("world");
        write_test_level_data(&source);
        let alias = format!("{}.", source.to_str().unwrap());
        let other = directory.join("other");

        assert_eq!(
            save_lock_key(source.to_str().unwrap()).await,
            save_lock_key(&alias).await
        );
        assert_ne!(
            save_lock_key(source.to_str().unwrap()).await,
            save_lock_key(other.to_str().unwrap()).await
        );
        fs::remove_dir_all(directory).unwrap();
    }

    #[tokio::test]
    async fn same_save_directory_compares_resolved_paths() {
        let directory = temporary_directory("same-save-directory");
        let world = directory.join("world");
        let other = directory.join("other");
        fs::create_dir_all(&world).unwrap();
        fs::create_dir_all(&other).unwrap();
        let world_name = world.to_str().unwrap();
        let missing = format!("{world_name}-missing");

        assert!(same_save_directory(world_name, world_name).await);
        assert!(!same_save_directory(world_name, other.to_str().unwrap()).await);
        assert!(!is_same_save_directory(world_name, &missing).await.unwrap());
        assert!(!is_same_save_directory(&missing, world_name).await.unwrap());
        #[cfg(unix)]
        {
            assert!(same_file_fallback(&world, &world).await);
            assert!(!same_file_fallback(&world, &other).await);
        }
        let upper = directory.join("World");
        let case_insensitive = match fs::create_dir(&upper) {
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => true,
            Ok(()) => false,
            Err(error) => panic!("failed to probe case sensitivity: {error}"),
        };
        assert_eq!(
            same_save_directory(world_name, upper.to_str().unwrap()).await,
            case_insensitive
        );
        assert!(same_save_directory_blocking(world_name, world_name));
        assert!(!same_save_directory_blocking(
            world_name,
            other.to_str().unwrap()
        ));
        assert!(!same_save_directory_blocking(world_name, &missing));
        assert_eq!(
            same_save_directory_blocking(world_name, upper.to_str().unwrap()),
            case_insensitive
        );
        if cfg!(windows) {
            let alias = format!("{world_name}.");
            assert!(same_save_directory(world_name, &alias).await);
            assert!(same_save_directory_blocking(world_name, &alias));
        }
        #[cfg(unix)]
        {
            let file = directory.join("file");
            fs::write(&file, "x").unwrap();
            let through_file = format!("{}/sub", file.to_str().unwrap());
            assert!(
                is_same_save_directory(world_name, &through_file)
                    .await
                    .is_err()
            );
        }
        fs::remove_dir_all(directory).unwrap();
    }

    #[cfg(any(windows, target_os = "macos"))]
    #[tokio::test]
    async fn save_locks_share_case_insensitive_names() {
        assert_eq!(
            save_lock_key("Case-Insensitive-Save").await,
            save_lock_key("case-insensitive-save").await
        );
        assert_ne!(
            save_lock_key("Case-Insensitive-Save").await,
            save_lock_key("Case-Insensitive-Other").await
        );
    }

    #[test]
    fn running_snapshot_uses_configured_hardcore() {
        let metadata = SaveMetadata {
            display_name: "World".to_string(),
            game_mode: GameMode::Creative,
            difficulty: Difficulty::Easy,
            difficulty_locked: false,
            hardcore: false,
            datapacks: BTreeMap::new(),
        };

        let stopped = resolve_save_settings(&metadata, None, None);
        assert_eq!(stopped.game_mode, GameMode::Creative);
        assert_eq!(stopped.difficulty, Difficulty::Easy);
        assert!(!stopped.difficulty_locked);
        assert!(!stopped.hardcore);

        let running = resolve_save_settings(&metadata, Some((Difficulty::Hard, true)), Some(true));
        assert_eq!(running.game_mode, GameMode::Creative);
        assert_eq!(running.difficulty, Difficulty::Hard);
        assert!(running.difficulty_locked);
        assert!(running.hardcore);
    }

    #[test]
    fn imported_save_prefers_modern_hardcore_over_legacy_tag() {
        let directory = temporary_directory("imported-hardcore");
        write_test_level_data(&directory);
        let fallback =
            SaveSettings::normalized(GameMode::Survival, Difficulty::Normal, false, false);
        for hardcore in [false, true] {
            let mut root = read_level_data(&directory).unwrap();
            let data = data_compound_mut(&mut root).unwrap();
            data.put_bool("hardcore", !hardcore);
            let mut modern = NbtCompound::new();
            modern.put_bool("hardcore", hardcore);
            data.put_compound("difficulty_settings", modern);
            write_level_data(&directory, root).unwrap();
            let metadata = read_save_metadata(&directory, fallback).unwrap();
            assert_eq!(metadata.hardcore, hardcore);
        }
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn renaming_running_save_after_switch_preserves_next_start_hardcore() {
        let directory = temporary_directory("rename-after-switch");
        write_test_level_data(&directory);
        for saved in [false, true] {
            let edit = SaveEdit::new(
                "A".into(),
                GameMode::Survival,
                Difficulty::Hard,
                true,
                saved,
            );
            edit_save_metadata(&directory, &edit, false, false).unwrap();
            let mut root = read_level_data(&directory).unwrap();
            let data = data_compound_mut(&mut root).unwrap();
            let mut modern = data.get_compound("difficulty_settings").unwrap().clone();
            modern.put_bool("hardcore", false);
            data.put_compound("difficulty_settings", modern);
            write_level_data(&directory, root).unwrap();

            let mut config = DocumentMut::new();
            let other = SaveSettings {
                hardcore: !saved,
                ..edit.settings
            };
            set_save_configuration(&mut config, Some("B"), other);
            let metadata = read_save_metadata(&directory, other).unwrap();
            let runtime = Some((Difficulty::Hard, true));
            let form = resolve_save_settings(&metadata, runtime, None);
            edit_save_metadata(
                &directory,
                &SaveEdit {
                    display_name: "Renamed".into(),
                    settings: form,
                    submitted: form,
                },
                false,
                false,
            )
            .unwrap();

            let renamed = read_save_metadata(&directory, other).unwrap();
            assert_eq!(renamed.display_name, "Renamed");
            set_save_configuration(
                &mut config,
                Some("A"),
                resolve_save_settings(&renamed, runtime, None),
            );
            assert_eq!(config["hardcore"].as_bool(), Some(saved));
        }
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn switching_away_from_legacy_save_preserves_configured_hardcore() {
        let path = temporary_directory("switch-legacy-hardcore");
        write_test_level_data(&path);
        let mut config = DocumentMut::new();
        let original = SaveSettings::normalized(GameMode::Survival, Difficulty::Hard, true, true);
        let other = SaveSettings::normalized(GameMode::Survival, Difficulty::Normal, false, false);
        set_save_configuration(&mut config, Some("A"), original);
        assert_eq!(read_local_hardcore(&path).unwrap(), None);

        write_local_hardcore(&path, config["hardcore"].as_bool().unwrap()).unwrap();
        set_save_configuration(&mut config, Some("B"), other);
        assert_eq!(config["hardcore"].as_bool(), Some(false));
        let original_metadata = read_save_metadata(&path, other).unwrap();
        set_save_configuration(
            &mut config,
            Some("A"),
            resolve_save_settings(&original_metadata, None, None),
        );
        assert_eq!(config["hardcore"].as_bool(), Some(true));
        fs::remove_dir_all(path).unwrap();
    }

    #[test]
    fn writes_missing_local_hardcore_and_replaces_existing_value() {
        let path = temporary_directory("local-hardcore");
        fs::create_dir_all(&path).unwrap();
        assert_eq!(read_local_hardcore(&path).unwrap(), None);
        write_local_hardcore(&path, true).unwrap();
        assert_eq!(read_local_hardcore(&path).unwrap(), Some(true));
        write_local_hardcore(&path, false).unwrap();
        assert_eq!(read_local_hardcore(&path).unwrap(), Some(false));
        fs::remove_dir_all(path).unwrap();
    }

    #[test]
    fn invalid_local_hardcore_falls_back_to_level_data() {
        let path = temporary_directory("invalid-local-hardcore");
        write_test_level_data(&path);
        let fallback =
            SaveSettings::normalized(GameMode::Survival, Difficulty::Normal, false, false);
        fs::write(path.join(LOCAL_HARDCORE_FILE), "yes").unwrap();
        assert!(read_local_hardcore(&path).is_err());
        assert!(!read_save_metadata(&path, fallback).unwrap().hardcore);
        assert!(archive_level_data(&path, None).is_err());
        assert!(archive_level_data(&path, Some(true)).is_ok());

        fs::remove_file(path.join(LOCAL_HARDCORE_FILE)).unwrap();
        fs::create_dir(path.join(LOCAL_HARDCORE_FILE)).unwrap();
        assert!(read_local_hardcore(&path).is_err());
        assert!(!read_save_metadata(&path, fallback).unwrap().hardcore);
        fs::remove_dir_all(path).unwrap();
    }

    #[test]
    fn invalid_save_configuration_fails_closed() {
        let error = match parse_save_configuration(
            "default_level_name = [",
            "world",
            SaveSettings {
                game_mode: GameMode::Survival,
                difficulty: Difficulty::Normal,
                difficulty_locked: false,
                hardcore: false,
            },
        ) {
            Ok(_) => panic!("invalid configuration should fail"),
            Err(error) => error,
        };

        assert!(matches!(
            error,
            SaveError::Io(error) if error.kind() == io::ErrorKind::InvalidData
        ));
    }

    #[test]
    fn editing_metadata_preserves_unknown_fields_and_enforces_hardcore_settings() {
        let directory = temporary_directory("save-metadata");
        write_test_level_data(&directory);
        let edit = SaveEdit::new(
            "Renamed".to_string(),
            GameMode::Creative,
            Difficulty::Easy,
            false,
            true,
        );

        edit_save_metadata(&directory, &edit, true, false).unwrap();

        let root = read_level_data(&directory).unwrap();
        let data = root.get_compound("Data").unwrap();
        assert_eq!(data.get_string("LevelName"), Some("Renamed"));
        assert_eq!(data.get_int("GameType"), Some(0));
        assert_eq!(data.get_byte("Difficulty"), Some(3));
        assert_eq!(data.get_bool("DifficultyLocked"), Some(true));
        assert_eq!(data.get_bool("hardcore"), Some(true));
        assert_eq!(data.get_long("UnknownField"), Some(42));
        let modern = data.get_compound("difficulty_settings").unwrap();
        assert_eq!(modern.get_string("difficulty"), Some("hard"));
        assert_eq!(modern.get_bool("locked"), Some(true));
        assert_eq!(modern.get_bool("hardcore"), Some(true));
        assert!(!directory.join("level.dat_old").exists());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn editing_running_metadata_preserves_file_difficulty_settings() {
        let directory = temporary_directory("running-save-metadata");
        write_test_level_data(&directory);
        let persisted = SaveEdit::new(
            "Original".to_string(),
            GameMode::Creative,
            Difficulty::Easy,
            false,
            false,
        );
        edit_save_metadata(&directory, &persisted, true, false).unwrap();
        let runtime = SaveEdit::new(
            "Renamed".to_string(),
            GameMode::Survival,
            Difficulty::Hard,
            true,
            true,
        );

        edit_save_metadata(&directory, &runtime, false, false).unwrap();

        let root = read_level_data(&directory).unwrap();
        let data = root.get_compound("Data").unwrap();
        assert_eq!(data.get_string("LevelName"), Some("Renamed"));
        assert_eq!(data.get_int("GameType"), Some(0));
        assert_eq!(data.get_byte("Difficulty"), Some(1));
        assert_eq!(data.get_bool("DifficultyLocked"), Some(false));
        assert_eq!(data.get_bool("hardcore"), Some(true));
        let modern = data.get_compound("difficulty_settings").unwrap();
        assert_eq!(modern.get_string("difficulty"), Some("easy"));
        assert_eq!(modern.get_bool("locked"), Some(false));
        assert_eq!(modern.get_bool("hardcore"), Some(true));
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn toggling_a_known_datapack_moves_it_between_lists() {
        let directory = temporary_directory("datapack");
        write_test_level_data(&directory);

        assert!(toggle_datapack_metadata(&directory, "file/example", false).unwrap());
        assert!(!toggle_datapack_metadata(&directory, "file/missing", true).unwrap());

        let metadata = read_save_metadata(
            &directory,
            SaveSettings {
                game_mode: GameMode::Survival,
                difficulty: Difficulty::Normal,
                difficulty_locked: false,
                hardcore: false,
            },
        )
        .unwrap();
        assert_eq!(metadata.datapacks.get("file/example"), Some(&false));
        assert_eq!(metadata.datapacks.get("vanilla"), Some(&true));
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn archive_copies_unmodified_level_data_as_is() {
        let parent = temporary_directory("archive-unmodified");
        let source = parent.join("world");
        write_test_level_data(&source);
        let archive_path = parent.join("world.zip");

        assert!(archive_level_data(&source, None).unwrap().is_none());
        create_save_archive(&source, &archive_path, None).unwrap();
        let mut archive = zip::ZipArchive::new(File::open(&archive_path).unwrap()).unwrap();
        let mut bytes = Vec::new();
        io::copy(&mut archive.by_name("world/level.dat").unwrap(), &mut bytes).unwrap();
        assert_eq!(bytes, fs::read(source.join(LEVEL_DATA_FILE)).unwrap());
        drop(archive);
        fs::remove_dir_all(parent).unwrap();
    }

    #[test]
    fn archive_keeps_legacy_hardcore_editable_after_round_trip() {
        let source = temporary_directory("archive-legacy-round-trip");
        let fallback =
            SaveSettings::normalized(GameMode::Survival, Difficulty::Normal, false, false);
        for hardcore in [false, true] {
            write_test_level_data(&source);
            let bytes = archive_level_data(&source, Some(!hardcore))
                .unwrap()
                .unwrap();
            let mut root = read_gzip_compound_tag(io::Cursor::new(bytes)).unwrap();
            let data = data_compound_mut(&mut root).unwrap();
            assert_eq!(data.get_bool("hardcore"), Some(!hardcore));
            data.put_bool("hardcore", hardcore);
            write_level_data(&source, root).unwrap();

            assert_eq!(
                read_save_metadata(&source, fallback).unwrap().hardcore,
                hardcore
            );
        }
        fs::remove_dir_all(source).unwrap();
    }

    #[test]
    fn archive_preserves_existing_modern_difficulty_settings() {
        let source = temporary_directory("archive-modern");
        write_test_level_data(&source);
        let mut root = read_level_data(&source).unwrap();
        let data = data_compound_mut(&mut root).unwrap();
        let mut modern = NbtCompound::new();
        modern.put_string("difficulty", "hard".to_string());
        modern.put_bool("locked", true);
        modern.put_bool("hardcore", true);
        data.put_compound("difficulty_settings", modern);
        write_level_data(&source, root).unwrap();

        let bytes = archive_level_data(&source, Some(false)).unwrap().unwrap();
        let root = read_gzip_compound_tag(io::Cursor::new(bytes)).unwrap();
        let data = root.get_compound("Data").unwrap();
        let modern = data.get_compound("difficulty_settings").unwrap();
        assert_eq!(data.get_bool("hardcore"), Some(false));
        assert_eq!(modern.get_bool("hardcore"), Some(false));
        assert_eq!(modern.get_string("difficulty"), Some("hard"));
        assert_eq!(modern.get_bool("locked"), Some(true));
        fs::remove_dir_all(source).unwrap();
    }

    #[test]
    fn archive_prefers_configured_hardcore_and_excludes_local_settings() {
        let parent = temporary_directory("archive-local-hardcore");
        let source = parent.join("world");
        write_test_level_data(&source);
        for (configured, local, expected) in [
            (Some(true), false, true),
            (Some(false), true, false),
            (None, true, true),
        ] {
            write_local_hardcore(&source, local).unwrap();
            let snapshot = archive_level_data(&source, configured).unwrap();
            let archive_path = parent.join("world.zip");
            create_save_archive(&source, &archive_path, snapshot.as_deref()).unwrap();

            let mut archive = zip::ZipArchive::new(File::open(archive_path).unwrap()).unwrap();
            assert!(matches!(
                archive.by_name(&format!("world/{LOCAL_HARDCORE_FILE}")),
                Err(zip::result::ZipError::FileNotFound)
            ));
            let mut bytes = Vec::new();
            io::copy(&mut archive.by_name("world/level.dat").unwrap(), &mut bytes).unwrap();
            let root = read_gzip_compound_tag(io::Cursor::new(bytes)).unwrap();
            assert_eq!(
                root.get_compound("Data").unwrap().get_bool("hardcore"),
                Some(expected)
            );
            assert_eq!(read_local_hardcore(&source).unwrap(), Some(local));
        }
        fs::remove_dir_all(parent).unwrap();
    }

    #[test]
    fn archive_exports_configured_hardcore_without_local_settings() {
        let parent = temporary_directory("archive-source");
        let source = parent.join("world");
        write_test_level_data(&source);
        fs::write(source.join("notes.txt"), "hello").unwrap();
        fs::write(source.join("session.lock"), "locked").unwrap();

        let archive_path = parent.join("world.zip");

        let mut root = read_level_data(&source).unwrap();
        let data = data_compound_mut(&mut root).unwrap();
        data.put_byte("Difficulty", Difficulty::Hard as i8);
        data.put_bool("DifficultyLocked", true);
        write_level_data(&source, root).unwrap();
        let snapshot = archive_level_data(&source, Some(true)).unwrap();
        write_test_level_data(&source);
        create_save_archive(&source, &archive_path, snapshot.as_deref()).unwrap();

        let mut archive = zip::ZipArchive::new(File::open(archive_path).unwrap()).unwrap();
        assert!(archive.by_name("world/level.dat").is_ok());
        assert!(archive.by_name("world/notes.txt").is_ok());
        assert!(matches!(
            archive.by_name("world/session.lock"),
            Err(zip::result::ZipError::FileNotFound)
        ));
        assert!(matches!(
            archive.by_name(&format!("world/{LOCAL_HARDCORE_FILE}")),
            Err(zip::result::ZipError::FileNotFound)
        ));
        let mut bytes = Vec::new();
        io::copy(&mut archive.by_name("world/level.dat").unwrap(), &mut bytes).unwrap();
        let root = read_gzip_compound_tag(io::Cursor::new(bytes)).unwrap();
        let data = root.get_compound("Data").unwrap();
        assert_eq!(data.get_bool("hardcore"), Some(true));
        assert_eq!(data.get_byte("Difficulty"), Some(Difficulty::Hard as i8));
        assert_eq!(data.get_bool("DifficultyLocked"), Some(true));
        assert!(data.get_compound("difficulty_settings").is_none());
        fs::remove_dir_all(parent).unwrap();
    }

    #[test]
    fn archive_keeps_unrelated_tmp_entries_and_drops_staging_files() {
        let parent = temporary_directory("archive-staging");
        let source = parent.join("world");
        write_test_level_data(&source);
        fs::create_dir_all(source.join("data")).unwrap();
        fs::write(source.join("data/state.tmp"), "state").unwrap();
        let level_staging = format!("{LEVEL_DATA_STAGING}.0123456789abcdef.tmp");
        let marker_staging = format!("{LOCAL_HARDCORE_FILE}.0123456789abcdef.tmp");
        fs::write(source.join(&level_staging), "staged").unwrap();
        fs::write(source.join(&marker_staging), "true").unwrap();
        let archive_path = parent.join("world.zip");

        create_save_archive(&source, &archive_path, None).unwrap();

        let mut archive = zip::ZipArchive::new(File::open(archive_path).unwrap()).unwrap();
        assert!(archive.by_name("world/data/state.tmp").is_ok());
        assert!(matches!(
            archive.by_name(&format!("world/{level_staging}")),
            Err(zip::result::ZipError::FileNotFound)
        ));
        assert!(matches!(
            archive.by_name(&format!("world/{marker_staging}")),
            Err(zip::result::ZipError::FileNotFound)
        ));
        fs::remove_dir_all(parent).unwrap();
    }

    #[test]
    fn selected_save_configuration_preserves_unrelated_settings_and_comments() {
        let source = r#"# server
default_level_name = "world" # keep this comment
default_gamemode = "Survival"
default_difficulty = "Normal"
hardcore = false

[networking.java]
motd = "Hello"
"#;
        let mut document = source.parse::<DocumentMut>().unwrap();
        set_save_configuration(
            &mut document,
            Some("new world"),
            SaveSettings {
                game_mode: GameMode::Adventure,
                difficulty: Difficulty::Hard,
                difficulty_locked: true,
                hardcore: true,
            },
        );
        let updated = document.to_string();
        let document = updated.parse::<DocumentMut>().unwrap();

        assert_eq!(document["default_level_name"].as_str(), Some("new world"));
        assert_eq!(document["default_gamemode"].as_str(), Some("Adventure"));
        assert_eq!(document["default_difficulty"].as_str(), Some("Hard"));
        assert_eq!(document["hardcore"].as_bool(), Some(true));
        assert_eq!(
            document["networking"]["java"]["motd"].as_str(),
            Some("Hello")
        );
        assert!(updated.contains("# keep this comment"));
    }

    #[test]
    fn editing_fails_cleanly_when_the_marker_path_is_a_directory() {
        let path = temporary_directory("marker-directory");
        write_test_level_data(&path);
        fs::create_dir(path.join(LOCAL_HARDCORE_FILE)).unwrap();
        let level_data = fs::read(path.join(LEVEL_DATA_FILE)).unwrap();
        let edit = SaveEdit::new(
            "Renamed".to_string(),
            GameMode::Survival,
            Difficulty::Normal,
            false,
            false,
        );

        assert!(edit_save_metadata(&path, &edit, true, false).is_err());

        assert_eq!(fs::read(path.join(LEVEL_DATA_FILE)).unwrap(), level_data);
        assert!(path.join(LOCAL_HARDCORE_FILE).is_dir());
        assert!(fs::read_dir(&path).unwrap().all(|entry| {
            !entry
                .unwrap()
                .file_name()
                .to_string_lossy()
                .ends_with(".tmp")
        }));
        fs::remove_dir_all(path).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn editing_keeps_the_level_data_permissions() {
        use std::os::unix::fs::PermissionsExt;

        let path = temporary_directory("level-permissions");
        write_test_level_data(&path);
        fs::set_permissions(
            path.join(LEVEL_DATA_FILE),
            fs::Permissions::from_mode(0o600),
        )
        .unwrap();
        let edit = SaveEdit::new(
            "Renamed".to_string(),
            GameMode::Survival,
            Difficulty::Normal,
            false,
            false,
        );

        edit_save_metadata(&path, &edit, true, false).unwrap();

        assert_eq!(
            fs::metadata(path.join(LEVEL_DATA_FILE))
                .unwrap()
                .permissions()
                .mode()
                & 0o777,
            0o600
        );
        fs::remove_dir_all(path).unwrap();
    }

    #[test]
    fn preserving_local_hardcore_skips_missing_and_unsafe_names() {
        let directory = temporary_directory("missing-save");
        let name = directory.file_name().unwrap().to_str().unwrap();

        preserve_local_hardcore(name, true).unwrap();
        preserve_local_hardcore("../escape", true).unwrap();

        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn normalizing_configured_save_names() {
        assert_eq!(normalized_save_name("./world").as_deref(), Some("world"));
        assert_eq!(normalized_save_name("world/").as_deref(), Some("world"));
        assert_eq!(normalized_save_name("world").as_deref(), Some("world"));
        assert_eq!(normalized_save_name("../escape"), None);
        assert_eq!(normalized_save_name("/absolute"), None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn editing_updates_the_symlink_target_of_level_data() {
        let path = temporary_directory("edit-symlinked-level-data");
        write_test_level_data(&path);
        fs::rename(path.join(LEVEL_DATA_FILE), path.join("LEVEL.DAT")).unwrap();
        std::os::unix::fs::symlink("LEVEL.DAT", path.join(LEVEL_DATA_FILE)).unwrap();
        let edit = SaveEdit::new(
            "Renamed".to_string(),
            GameMode::Survival,
            Difficulty::Normal,
            false,
            false,
        );

        edit_save_metadata(&path, &edit, true, false).unwrap();

        assert!(
            fs::symlink_metadata(path.join(LEVEL_DATA_FILE))
                .unwrap()
                .file_type()
                .is_symlink()
        );
        let root = read_level_data(&path).unwrap();
        assert_eq!(
            root.get_compound("Data").unwrap().get_string("LevelName"),
            Some("Renamed")
        );
        fs::remove_dir_all(path).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn archive_injects_hardcore_into_an_uppercase_level_data_name() {
        let parent = temporary_directory("archive-uppercase");
        let source = parent.join("world");
        write_test_level_data(&source);
        fs::rename(source.join(LEVEL_DATA_FILE), source.join("LEVEL.DAT")).unwrap();
        let root_data = archive_level_data(&source, Some(true)).unwrap();
        let archive_path = parent.join("world.zip");

        create_save_archive(&source, &archive_path, root_data.as_deref()).unwrap();

        let mut archive = zip::ZipArchive::new(File::open(archive_path).unwrap()).unwrap();
        let mut bytes = Vec::new();
        io::copy(&mut archive.by_name("world/LEVEL.DAT").unwrap(), &mut bytes).unwrap();
        let root = read_gzip_compound_tag(io::Cursor::new(bytes)).unwrap();
        assert_eq!(
            root.get_compound("Data").unwrap().get_bool("hardcore"),
            Some(true)
        );
        fs::remove_dir_all(parent).unwrap();
    }

    #[test]
    fn archive_keeps_a_separate_uppercase_level_data_file() {
        let parent = temporary_directory("archive-separate-uppercase");
        let source = parent.join("world");
        write_test_level_data(&source);
        fs::create_dir(parent.join("probe")).unwrap();
        let case_sensitive = match fs::create_dir(parent.join("PROBE")) {
            Ok(()) => true,
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => false,
            Err(error) => panic!("failed to probe case sensitivity: {error}"),
        };
        fs::remove_dir(parent.join("probe")).unwrap();
        let _ = fs::remove_dir(parent.join("PROBE"));
        if !case_sensitive {
            fs::remove_dir_all(parent).unwrap();
            return;
        }
        fs::write(source.join("LEVEL.DAT"), "unrelated").unwrap();

        let root_data = archive_level_data(&source, Some(true)).unwrap();
        let archive_path = parent.join("world.zip");
        create_save_archive(&source, &archive_path, root_data.as_deref()).unwrap();

        let mut archive = zip::ZipArchive::new(File::open(archive_path).unwrap()).unwrap();
        let mut bytes = Vec::new();
        io::copy(&mut archive.by_name("world/level.dat").unwrap(), &mut bytes).unwrap();
        let root = read_gzip_compound_tag(io::Cursor::new(bytes)).unwrap();
        assert_eq!(
            root.get_compound("Data").unwrap().get_bool("hardcore"),
            Some(true)
        );
        let mut upper = Vec::new();
        io::copy(&mut archive.by_name("world/LEVEL.DAT").unwrap(), &mut upper).unwrap();
        assert_eq!(String::from_utf8(upper).unwrap(), "unrelated");
        fs::remove_dir_all(parent).unwrap();
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn archive_updates_only_the_symlink_target_of_level_data() {
        let parent = temporary_directory("archive-symlinked-level-data");
        let source = parent.join("world");
        write_test_level_data(&source);
        fs::rename(source.join(LEVEL_DATA_FILE), source.join("LEVEL.DAT")).unwrap();
        fs::write(source.join("Level.dat"), "unrelated").unwrap();
        std::os::unix::fs::symlink("LEVEL.DAT", source.join(LEVEL_DATA_FILE)).unwrap();

        let root_data = archive_level_data(&source, Some(true)).unwrap();
        let archive_path = parent.join("world.zip");
        create_save_archive(&source, &archive_path, root_data.as_deref()).unwrap();

        let mut archive = zip::ZipArchive::new(File::open(archive_path).unwrap()).unwrap();
        let mut bytes = Vec::new();
        io::copy(&mut archive.by_name("world/LEVEL.DAT").unwrap(), &mut bytes).unwrap();
        let root = read_gzip_compound_tag(io::Cursor::new(bytes)).unwrap();
        assert_eq!(
            root.get_compound("Data").unwrap().get_bool("hardcore"),
            Some(true)
        );
        let mut other = Vec::new();
        io::copy(&mut archive.by_name("world/Level.dat").unwrap(), &mut other).unwrap();
        assert_eq!(String::from_utf8(other).unwrap(), "unrelated");
        fs::remove_dir_all(parent).unwrap();
    }
}

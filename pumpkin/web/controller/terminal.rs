use std::sync::Arc;

use axum::{
    body::Bytes,
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::{Map, Value, json};

use super::control::EmptyPayload;
use crate::{
    opanel::OPanel,
    storage::{JsonFile, StorageError},
    web::response::{ApiError, ApiResponse},
};

const SHORTCUTS: JsonFile<Map<String, Value>> = JsonFile::new("terminal-shortcuts.json", Map::new);
const SHORTCUT_NAME_MAX_LENGTH: usize = 30;

#[derive(Deserialize)]
struct ShortcutRequest {
    name: String,
    command: Option<String>,
}

pub(super) async fn get_commands(State(_opanel): State<Arc<OPanel>>) -> ApiError {
    ApiError::not_implemented()
}

pub(super) async fn send_command(State(_opanel): State<Arc<OPanel>>) -> ApiError {
    ApiError::not_implemented()
}

pub(super) async fn get_shortcuts(State(opanel): State<Arc<OPanel>>) -> Result<Response, ApiError> {
    let shortcuts = opanel
        .storage()
        .load_json(&SHORTCUTS)
        .await
        .map_err(storage_error)?
        .value;
    Ok(ApiResponse::ok(json!({"shortcuts": shortcuts})).into_response())
}

pub(super) async fn update_shortcut(
    State(opanel): State<Arc<OPanel>>,
    body: Bytes,
) -> Result<Response, ApiError> {
    let ShortcutRequest { name, command } = serde_json::from_slice(&body)
        .map_err(|_| ApiError::new(StatusCode::BAD_REQUEST, "Invalid request body."))?;
    if name.chars().all(char::is_whitespace)
        || name.encode_utf16().count() > SHORTCUT_NAME_MAX_LENGTH
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "Invalid shortcut name.",
        ));
    }
    let command = command.unwrap_or_default();
    if command.chars().all(char::is_whitespace) {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "Shortcut command is missing.",
        ));
    }

    opanel
        .storage()
        .update_json_map(&SHORTCUTS, |shortcuts| {
            shortcuts.insert(name, Value::String(command));
        })
        .await
        .map_err(storage_error)?;
    Ok(ApiResponse::ok(EmptyPayload {}).into_response())
}

pub(super) async fn remove_shortcut(
    State(opanel): State<Arc<OPanel>>,
    body: Bytes,
) -> Result<Response, ApiError> {
    let ShortcutRequest { name, .. } = serde_json::from_slice(&body)
        .map_err(|_| ApiError::new(StatusCode::BAD_REQUEST, "Invalid request body."))?;
    if name.chars().all(char::is_whitespace)
        || name.encode_utf16().count() > SHORTCUT_NAME_MAX_LENGTH
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "Invalid shortcut name.",
        ));
    }

    opanel
        .storage()
        .update_json_map(&SHORTCUTS, |shortcuts| {
            shortcuts.shift_remove(&name);
        })
        .await
        .map_err(storage_error)?;
    Ok(ApiResponse::ok(EmptyPayload {}).into_response())
}

fn storage_error(error: StorageError) -> ApiError {
    ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
}

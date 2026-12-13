use std::{path::PathBuf, sync::Arc};

use pumpkin::plugin::Context;
use thiserror::Error;
use tokio_util::sync::CancellationToken;

use crate::{
    config::OPanelConfig,
    downloads::DownloadRegistry,
    managers::{ManagerContext, ManagerLifecycleError, Managers},
    storage::{Storage, StorageError},
    utils::time::Uptimer,
};

pub struct OPanel {
    context: Arc<Context>,
    storage: Arc<Storage>,
    uptimer: Uptimer,
    shutdown: CancellationToken,
    managers: Managers,
    downloads: DownloadRegistry,
}

#[derive(Debug, Error)]
pub(crate) enum OPanelInitError {
    #[error("failed to initialize OPanel storage: {0}")]
    Storage(#[from] StorageError),
    #[error("failed to initialize OPanel managers: {0}")]
    Managers(#[from] ManagerLifecycleError),
}

impl OPanel {
    pub const VERSION: &str = env!("CARGO_PKG_VERSION");

    pub(crate) async fn initialize(context: Arc<Context>) -> Result<Arc<Self>, OPanelInitError> {
        let uptimer = Uptimer::new();
        let storage = Arc::new(Storage::open(PathBuf::from("opanel")).await?);
        let shortcuts = storage.root().join("terminal-shortcuts.json");
        if !shortcuts.exists() {
            let default_shortcuts = serde_json::json!({
                "设为白天": "time set day",
                "设为正午": "time set noon",
                "设为晚上": "time set night",
                "和平模式": "difficulty peaceful",
                "简单模式": "difficulty easy",
                "困难模式": "difficulty hard"
            });
            tokio::fs::write(&shortcuts, format!("{default_shortcuts:#}"))
                .await
                .map_err(|source| StorageError::Write {
                    path: shortcuts,
                    source,
                })?;
        }
        let shutdown = CancellationToken::new();
        let opanel = Arc::new_cyclic(move |opanel| {
            let manager_context = ManagerContext::new(opanel.clone(), shutdown.clone());
            Self {
                context,
                storage,
                uptimer,
                shutdown,
                managers: Managers::new(manager_context),
                downloads: DownloadRegistry::default(),
            }
        });

        opanel.managers.start().await?;
        Ok(opanel)
    }

    #[allow(dead_code)]
    pub fn context(&self) -> Arc<Context> {
        Arc::clone(&self.context)
    }

    pub fn config(&self) -> Arc<OPanelConfig> {
        self.managers().config().get()
    }

    #[allow(dead_code)]
    pub(crate) fn storage(&self) -> Arc<Storage> {
        Arc::clone(&self.storage)
    }

    pub(crate) fn uptimer(&self) -> &Uptimer {
        &self.uptimer
    }

    pub(crate) fn managers(&self) -> &Managers {
        &self.managers
    }

    pub(crate) fn downloads(&self) -> &DownloadRegistry {
        &self.downloads
    }

    pub(crate) async fn shutdown(&self) -> Result<(), ManagerLifecycleError> {
        self.shutdown.cancel();
        self.managers.shutdown().await
    }
}

impl Drop for OPanel {
    fn drop(&mut self) {
        // Wake manager tasks even if the host drops the plugin without completing async shutdown.
        self.shutdown.cancel();
    }
}

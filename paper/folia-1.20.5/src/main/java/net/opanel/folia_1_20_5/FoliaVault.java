package net.opanel.folia_1_20_5;

import net.opanel.common.OPanelVault;
import net.opanel.paper_helper.BasePaperVault;
import net.opanel.paper_helper.TaskRunner;
import org.bukkit.Server;

public class FoliaVault extends BasePaperVault implements OPanelVault {
    public FoliaVault(TaskRunner runner, Server server) {
        super(runner, server);
    }
}

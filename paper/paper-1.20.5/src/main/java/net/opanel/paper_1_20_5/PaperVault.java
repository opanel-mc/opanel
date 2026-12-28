package net.opanel.paper_1_20_5;

import net.opanel.common.OPanelVault;
import net.opanel.paper_helper.BasePaperVault;
import net.opanel.paper_helper.TaskRunner;
import org.bukkit.Server;

public class PaperVault extends BasePaperVault implements OPanelVault {
    public PaperVault(TaskRunner runner, Server server) {
        super(runner, server);
    }
}

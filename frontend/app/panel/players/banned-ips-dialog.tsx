import type { AxiosError } from "axios";
import type { APIResponse, BannedIpsResponse } from "@/lib/types";
import useSWR, { useSWRConfig } from "swr";
import { type PropsWithChildren, useState } from "react";
import { Plus, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableRow
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { toastError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { $ } from "@/lib/i18n";
import { BANNED_IPS_KEY, banIp, pardonIp } from "./player-utils";

export function BannedIpsDialog({
  children,
  asChild
}: PropsWithChildren & {
  asChild?: boolean
}) {
  const [dialogOpen, setDialogOpen] = useState<boolean>(false);
  const [inputtedIp, setInputtedIp] = useState<string>("");

  const { mutate } = useSWRConfig();
  const { data } = useSWR<APIResponse<BannedIpsResponse>, AxiosError>(dialogOpen ? BANNED_IPS_KEY : null, {
    onError(e) {
      toastError(e, $("players.banned-ips.fetch.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")]
      ]);
    }
  });
  const bannedIps = data?.bannedIps ?? [];

  const handleBanIp = async (ip: string) => {
    if(bannedIps.includes(ip)) {
      toast.warning($("players.banned-ips.add.exist"));
      return;
    }
    
    if(!(await banIp(ip))) return;
    setInputtedIp("");
    mutate(BANNED_IPS_KEY);
  };

  const handlePardonIp = async (ip: string) => {
    if(await pardonIp(ip)) mutate(BANNED_IPS_KEY);
  };

  const handleOpenChange = (open: boolean) => {
    setDialogOpen(open);
    if(!open) setInputtedIp("");
  };

  return (
    <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild={asChild}>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{$("players.banned-ips.title")}</DialogTitle>
          <DialogDescription>
            {$("players.banned-ips.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="border rounded-md">
          <div className="max-h-64 overflow-y-auto o-scrollbar">
            <Table>
              <TableBody>
                {bannedIps.map((ip, i) => (
                  <TableRow key={i}>
                    <TableCell>{ip}</TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="float-right h-4 hover:!bg-transparent cursor-pointer"
                        title={$("players.banned-ips.pardon")}
                        onClick={() => handlePardonIp(ip)}>
                        <ShieldOff className="stroke-green-600"/>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className={cn("p-2 flex gap-2", bannedIps.length > 0 && "border-t")}>
            <Input
              value={inputtedIp}
              placeholder={$("players.banned-ips.input.placeholder")}
              className="h-8 rounded-sm"
              onInput={(e) => setInputtedIp((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => (e.key === "Enter" && inputtedIp.length > 0) && handleBanIp(inputtedIp)}/>
            <Button
              variant="ghost"
              size="icon-sm"
              className="cursor-pointer"
              disabled={inputtedIp.length === 0}
              onClick={() => handleBanIp(inputtedIp)}>
              <Plus />
            </Button>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{$("dialog.close")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

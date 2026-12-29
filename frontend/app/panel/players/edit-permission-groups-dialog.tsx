import type { AxiosError } from "axios";
import type { APIResponse, LuckPermsUserResponse, Player } from "@/lib/types";
import useSWR, { useSWRConfig } from "swr";
import { useEffect, useId, useState, type PropsWithChildren } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-format-parse";
import { toast } from "sonner";
import { z } from "zod";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { toastError } from "@/lib/api";
import { USER_GROUPS_KEY, usePermissionGroups } from "@/hooks/use-permission-groups";
import { revalidateBeforePaint } from "@/lib/swr";
import { $ } from "@/lib/i18n";
import { addPlayerGroup, removePlayerGroup, type PlayerGroupMembership } from "./player-utils";

const formSchema = z.object({
  groups: z.array(z.boolean())
});

export function EditPermissionGroupsDialog({
  player,
  children,
  asChild
}: PropsWithChildren & {
  player: Player
  asChild?: boolean
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild={asChild}>{children}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] flex flex-col">
        <DialogHeader>
          <DialogTitle>{$("players.action.edit-permission-groups")}</DialogTitle>
          <DialogDescription className="wrap-break-word">
            {$("players.action.edit-permission-groups.description", player.name ?? player.uuid)}
          </DialogDescription>
        </DialogHeader>
        <PermissionGroupsForm key={player.uuid} player={player} onSaved={() => setOpen(false)}/>
      </DialogContent>
    </Dialog>
  );
}

function PermissionGroupsForm({
  player,
  onSaved
}: {
  player: Player
  onSaved: () => void
}) {
  const [options, setOptions] = useState<PlayerGroupMembership[] | null>(null);
  const formId = useId();

  const { mutate } = useSWRConfig();
  const { data: groups, error: groupsError, isValidating: loadingGroups } = usePermissionGroups();
  const { data, error, isValidating: loadingUser, mutate: refreshUser } = useSWR<APIResponse<LuckPermsUserResponse>, AxiosError>(
    `/api/luckperms/users/${player.uuid}`,
    {
      use: [revalidateBeforePaint],
      onError(e) {
        toastError(e, $("permissions.fetch.error"), [
          [400, $("common.error.400")],
          [401, $("common.error.401")],
          [404, $("players.action.edit-permission-groups.error.404")],
          [500, $("common.error.500")],
          [503, $("permissions.error.503")]
        ]);
      }
    }
  );

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { groups: [] }
  });
  const { dirtyFields, isDirty, isSubmitting } = form.formState;
  const isLoading = !options && !groupsError && !error;
  const readOnly = (
    loadingGroups
    || loadingUser
    || !!groupsError
    || (!!error && !isDirty)
  );

  useEffect(() => {
    // Keep the order of the switches stable while editing or retrying a partial save.
    if(
      !groups
      || !data
      || readOnly
      || isDirty
      || isSubmitting
    ) return;
    const memberships: PlayerGroupMembership[] = [];
    for(const node of data.user.nodes) {
      if(node.type !== "inheritance" || !node.value || !node.group) continue;
      if(node.expiry && node.expiry * 1000 <= Date.now()) continue;
      memberships.push({ group: node.group, contexts: node.contexts, expiry: node.expiry });
    }

    const assigned = new Set(memberships.map(({ group }) => group));
    const available = groups.groups.filter(({ name }) => !assigned.has(name));
    const choices = [
      ...memberships,
      ...available.map(({ name }) => ({ group: name, contexts: {} }))
    ];
    setOptions(choices);
    form.reset({ groups: choices.map(({ group }) => assigned.has(group)) });
  }, [groups, data, readOnly, isDirty, isSubmitting, form]);

  const handleSubmit = async (values: z.infer<typeof formSchema>) => {
    if(!options || readOnly) return;

    const changes = options.map((membership, index) => ({
      membership,
      index,
      checked: values.groups[index]
    }))
      .filter(({ index }) => dirtyFields.groups?.[index])
      .sort((a, b) => Number(b.checked) - Number(a.checked));
    let saved = 0;

    for(const { membership, index, checked } of changes) {
      const errorMessage = (
        saved > 0
        ? $("players.action.edit-permission-groups.error.partial", saved, changes.length)
        : undefined
      );
      const success = (
        checked
        ? await addPlayerGroup(player.uuid, membership, false, errorMessage)
        : await removePlayerGroup(player.uuid, membership, false, errorMessage)
      );
      if(!success) break;

      form.resetField(`groups.${index}`, { defaultValue: checked });
      saved++;
    }

    if(saved > 0) {
      mutate(USER_GROUPS_KEY);
      refreshUser();
    }
    if(saved !== changes.length) return;
    toast.success($("players.action.edit-permission-groups.success"));
    onSaved();
  };

  return (
    <form
      className="min-h-0 flex flex-col gap-4"
      onSubmit={(e) => {
        e.stopPropagation();
        form.handleSubmit(handleSubmit)(e);
      }}>
      <div className="max-h-96 pr-2 flex flex-col gap-4 overflow-y-auto o-scrollbar">
        {isLoading && <Spinner className="mx-auto"/>}
        {(!isLoading && !options) && <p className="text-sm text-muted-foreground">{$("permissions.fetch.error")}</p>}
        {options?.length === 0 && <p className="text-sm text-muted-foreground">{$("permissions.groups.empty")}</p>}
        {options?.map(({ group, contexts, expiry }, index) => (
          <Controller
            key={index}
            control={form.control}
            name={`groups.${index}`}
            render={({ field }) => (
              <Field orientation="horizontal">
                <FieldLabel className="flex-1 flex-wrap break-all" htmlFor={`${formId}-${field.name}`}>
                  {group}
                  {Object.entries(contexts).map(([name, values]) => (
                    <Badge key={name} variant="outline" className="whitespace-normal break-all">
                      <span className="text-muted-foreground">{name} =</span>
                      {values.join(", ")}
                    </Badge>
                  ))}
                  {expiry && (
                    <span className="text-xs text-muted-foreground">
                      {$("permissions.nodes.expiry")} {format(new Date(expiry * 1000), "YYYY-MM-DD HH:mm:ss")}
                    </span>
                  )}
                </FieldLabel>
                <Switch
                  id={`${formId}-${field.name}`}
                  ref={field.ref}
                  checked={field.value}
                  disabled={isSubmitting || readOnly}
                  onCheckedChange={field.onChange}/>
              </Field>
            )}/>
        ))}
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={isSubmitting}>{$("dialog.cancel")}</Button>
        </DialogClose>
        <Button type="submit" disabled={!isDirty || isSubmitting || readOnly}>{$("dialog.save")}</Button>
      </DialogFooter>
    </form>
  );
}

import type { CommandShortcut } from "@/lib/types";
import { type PropsWithChildren, useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FieldLabel, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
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
import { $ } from "@/lib/i18n";
import { googleSansCode } from "@/lib/fonts";
import { cn } from "@/lib/utils";

const formSchema = z.object({
  command: z.string().trim().nonempty($("terminal.shortcut.form.command.empty"))
});

type ShortcutAction = (shortcut: CommandShortcut, command: string) => Promise<boolean>;

export function EditShortcutDialog({
  children,
  asChild,
  container,
  shortcut,
  onEdit,
  onMigrate
}: PropsWithChildren & {
  asChild?: boolean
  container?: HTMLElement | null
  shortcut: CommandShortcut
  onEdit: ShortcutAction
  onMigrate?: ShortcutAction
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const formId = useId();
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    mode: "onChange",
    defaultValues: { command: shortcut.command }
  });

  const handleOpenChange = (open: boolean) => {
    if(open) form.reset({ command: shortcut.command });
    setDialogOpen(open);
  };

  const handleSubmit = async (values: z.infer<typeof formSchema>) => {
    if(await onEdit(shortcut, values.command)) setDialogOpen(false);
  };

  const handleMigrateSubmit = async (values: z.infer<typeof formSchema>) => {
    if(await onMigrate?.(shortcut, values.command)) setDialogOpen(false);
  };

  return (
    <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild={asChild}>{children}</DialogTrigger>
      <DialogContent container={container} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(handleSubmit)}>
          <DialogHeader>
            <DialogTitle>{$("terminal.shortcut.edit.title")}</DialogTitle>
            <DialogDescription>
              {onMigrate ? $("terminal.shortcut.migrate.description") : $("terminal.shortcut.edit.description")}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={`${formId}-name`}>{$("terminal.shortcut.form.name.label")}</FieldLabel>
            <Input id={`${formId}-name`} value={shortcut.name} disabled/>
          </Field>
          <Controller
            control={form.control}
            name="command"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${formId}-${field.name}`}>{$("terminal.shortcut.form.command.label")}</FieldLabel>
                <Input
                  id={`${formId}-${field.name}`}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={fieldState.invalid ? `${formId}-${field.name}-error` : undefined}
                  className={googleSansCode.className}
                  autoComplete="off"
                  placeholder={$("terminal.shortcut.form.command.placeholder")}
                  {...field}/>
                {fieldState.invalid && (
                  <FieldError id={`${formId}-${field.name}-error`} errors={[fieldState.error]}/>
                )}
              </Field>
            )}/>
          <DialogFooter className={cn("flex flex-row flex-wrap [&_button]:cursor-pointer", !onMigrate && "*:flex-1")}>
            {onMigrate && (
              <Button
                type="button"
                variant="outline"
                onClick={form.handleSubmit(handleMigrateSubmit)}>
                {$("terminal.shortcut.migrate")}
              </Button>
            )}
            <DialogClose className="ml-auto" asChild>
              <Button type="button" variant="outline">{$("dialog.cancel")}</Button>
            </DialogClose>
            <Button type="submit">
              {$("dialog.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

import { useSWRConfig } from "swr";
import { useId, useState, type PropsWithChildren } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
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
import { MinecraftText } from "@/components/mc-text";
import { Field, FieldLabel, FieldError } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { sendPostRequest, toastError } from "@/lib/api";
import { purify } from "@/lib/formatting-codes/text";
import { stringToBase64 } from "@/lib/utils";
import { $ } from "@/lib/i18n";
import { SERVER_INFO_KEY } from "@/hooks/use-server-info";
import { Text } from "@/components/i18n-text";

const formSchema = z.object({
  motd: z.string()
    .nonempty($("dashboard.motd.textarea.empty"))
    .refine((str) => str.split("\n").length <= 2, $("dashboard.motd.textarea.max-lines"))
});

export function MotdEditor({
  motd,
  asChild,
  children
}: PropsWithChildren<{
  motd: string
  asChild?: boolean
}>) {
  const { mutate } = useSWRConfig();
  const [dialogOpen, setDialogOpen] = useState(false);

  const formId = useId();
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    values: { motd: purify(motd) },
    resetOptions: { keepDirtyValues: true }
  });

  const handleOpenChange = (open: boolean) => {
    if(open) form.reset({ motd: purify(motd) });
    setDialogOpen(open);
  };

  const handleSubmit = async (values: z.infer<typeof formSchema>) => {
    try {
      await sendPostRequest("/api/info/motd", stringToBase64(values.motd));
      mutate(SERVER_INFO_KEY);
      setDialogOpen(false);
    } catch (e: any) {
      toastError(e, $("dashboard.motd.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  };

  return (
    <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild={asChild}>
        {children}
      </DialogTrigger>
      <DialogContent>
        <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(handleSubmit)}>
          <DialogHeader>
            <DialogTitle>{$("dashboard.motd.title")}</DialogTitle>
            <DialogDescription>
              {$("dashboard.motd.description.line")}
            </DialogDescription>
          </DialogHeader>
          <Controller
            control={form.control}
            name="motd"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${formId}-${field.name}`} className="sr-only">{$("dashboard.motd.title")}</FieldLabel>
                <div className="min-w-0 flex flex-col gap-3">
                  <MinecraftText maxLines={2} className="wrap-anywhere">{"§7"+ field.value}</MinecraftText>
                  <Textarea
                    id={`${formId}-${field.name}`}
                    aria-invalid={fieldState.invalid}
                    aria-describedby={fieldState.invalid ? `${formId}-${field.name}-error` : undefined}
                    {...field}
                    rows={2}
                    placeholder={$("dashboard.motd.textarea.placeholder")}
                    onKeyDown={(e) => (e.key === "Enter" && e.ctrlKey) && form.handleSubmit(handleSubmit)()}/>
                </div>
                {fieldState.invalid && (
                  <FieldError id={`${formId}-${field.name}-error`} errors={[fieldState.error]}/>
                )}
              </Field>
            )}/>
          <DialogFooter className="flex flex-row !justify-between">
            <div className="space-x-4">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="cursor-pointer"
                onClick={() => form.setValue("motd", form.getValues().motd + "§", { shouldDirty: true })}>
                §
              </Button>
              <Text
                id="dashboard.motd.hint"
                args={[
                  <><kbd>ctrl</kbd>+<kbd>Enter</kbd></>
                ]}
                className="max-sm:hidden text-sm text-muted-foreground"/>
            </div>
            <div className="space-x-2">
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  {$("dialog.cancel")}
                </Button>
              </DialogClose>
              <Button type="submit">{$("dialog.save")}</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

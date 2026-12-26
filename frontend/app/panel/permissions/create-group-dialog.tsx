import { type PropsWithChildren, useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { $ } from "@/lib/i18n";

const formSchema = z.object({
  name: z.string().trim().nonempty($("permissions.form.required"))
});

export function CreateGroupDialog({
  children,
  onCreate
}: PropsWithChildren & {
  onCreate: (name: string) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: "" }
  });

  const handleOpenChange = (open: boolean) => {
    if(open) form.reset();
    setOpen(open);
  };

  const handleSubmit = async ({ name }: z.infer<typeof formSchema>) => {
    if(await onCreate(name)) setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(handleSubmit)}>
          <DialogHeader>
            <DialogTitle>{$("permissions.groups.create")}</DialogTitle>
          </DialogHeader>
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={id}>{$("permissions.groups.name")}</FieldLabel>
                <Input id={id} autoComplete="off" aria-invalid={fieldState.invalid} {...field}/>
                <FieldError errors={[fieldState.error]}/>
              </Field>
            )}/>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">{$("dialog.cancel")}</Button>
            </DialogClose>
            <Button type="submit" disabled={form.formState.isSubmitting}>{$("dialog.create")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

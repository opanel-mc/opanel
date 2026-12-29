import type { LuckPermsNode } from "@/lib/types";
import { useSWRConfig } from "swr";
import { type PropsWithChildren, useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-format-parse";
import { Plus, X } from "lucide-react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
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
import { Field, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { $ } from "@/lib/i18n";
import { isGroupKey } from "@/hooks/use-permission-groups";
import {
  editMeta,
  editPermission,
  EXPIRY_SECOND_FORMAT,
  getExpiry
} from "./permission-utils";

const types: Record<string, string> = {
  permission: $("permissions.nodes.permission"),
  prefix: $("permissions.nodes.prefix"),
  suffix: $("permissions.nodes.suffix")
};

type EditNodeDialogProps = {
  groupName: string
  node: LuckPermsNode
};

export function EditNodeDialog({ children, ...props }: PropsWithChildren<EditNodeDialogProps>) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto o-scrollbar">
        <EditNodeForm {...props} onSaved={() => setOpen(false)}/>
      </DialogContent>
    </Dialog>
  );
}

function EditNodeForm({
  groupName,
  node,
  onSaved
}: EditNodeDialogProps & {
  onSaved: () => void
}) {
  const { mutate } = useSWRConfig();
  const formId = useId();
  const type = node.type;

  const formSchema = z.object({
    content: z.string().refine((value) => type === "weight" || !!value.trim(), $("permissions.form.required")),
    value: z.boolean(),
    number: z.string().refine((value) => (
      type === "permission"
      || (/^-?\d+$/.test(value) && Number(value) >= -2147483648 && Number(value) <= 2147483647)
    ), $("permissions.form.integer")),
    expiry: z.string().refine((value) => {
      const timestamp = getExpiry(value, node.expiry);
      return timestamp === undefined || timestamp * 1000 > Date.now();
    }, $("permissions.form.expiry.error")),
    contexts: z.array(z.object({
      key: z.string().trim().nonempty($("permissions.form.required")),
      value: z.string().trim().nonempty($("permissions.form.required"))
    }))
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      content: type === "permission" ? node.key : node.text ?? "",
      value: node.value,
      number: String(node.weight ?? node.priority ?? 0),
      expiry: node.expiry ? format(new Date(node.expiry * 1000), EXPIRY_SECOND_FORMAT) : "",
      contexts: Object.entries(node.contexts).flatMap(([key, values]) => (
        values.map((value) => ({ key, value }))
      ))
    }
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "contexts" });

  const handleSubmit = async (values: z.infer<typeof formSchema>) => {
    const contexts = new Map<string, string[]>();
    for(const { key, value } of values.contexts) {
      const entries = contexts.get(key) ?? [];
      if(!entries.includes(value)) entries.push(value);
      contexts.set(key, entries);
    }
    const data = {
      contexts: Object.fromEntries(contexts),
      expiry: getExpiry(values.expiry, node.expiry)
    };

    let saved: boolean;
    if(type === "permission") {
      saved = await editPermission(groupName, node, { ...data, key: values.content.trim(), value: values.value });
    } else {
      const key = (
        type === "weight"
        ? `weight.${Number(values.number)}`
        : `${type}.${Number(values.number)}.${values.content}`
      );
      saved = await editMeta(groupName, node, { ...data, key, value: node.value });
    }
    if(!saved) return;
    onSaved();
    mutate(isGroupKey);
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(handleSubmit)}>
      <DialogHeader>
        <DialogTitle>{$("permissions.nodes.edit")}</DialogTitle>
        <DialogDescription className="break-all">{$("permissions.nodes.group", groupName)}</DialogDescription>
      </DialogHeader>
      {type !== "weight" && (
        <Controller
          control={form.control}
          name="content"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${formId}-content`}>{types[type]}</FieldLabel>
              <Input
                id={`${formId}-content`}
                autoComplete="off"
                placeholder={type === "permission" ? "example.command" : undefined}
                aria-invalid={fieldState.invalid}
                {...field}/>
              <FieldError errors={[fieldState.error]}/>
            </Field>
          )}/>
      )}
      {type === "permission" && (
        <Controller
          control={form.control}
          name="value"
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor={`${formId}-value`}>{$("permissions.nodes.value")}</FieldLabel>
              <Select value={String(field.value)} onValueChange={(value) => field.onChange(value === "true")}>
                <SelectTrigger id={`${formId}-value`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">{$("permissions.nodes.allow")}</SelectItem>
                  <SelectItem value="false">{$("permissions.nodes.deny")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}/>
      )}
      {type !== "permission" && (
        <Controller
          control={form.control}
          name="number"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${formId}-number`}>
                {type === "weight" ? $("permissions.groups.weight") : $("permissions.nodes.priority")}
              </FieldLabel>
              <Input id={`${formId}-number`} type="number" aria-invalid={fieldState.invalid} {...field}/>
              <FieldError errors={[fieldState.error]}/>
            </Field>
          )}/>
      )}
      <Controller
        control={form.control}
        name="expiry"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={`${formId}-expiry`}>{$("permissions.form.expiry")}</FieldLabel>
            <Input id={`${formId}-expiry`} type="datetime-local" step="1" aria-invalid={fieldState.invalid} {...field}/>
            <FieldError errors={[fieldState.error]}/>
          </Field>
        )}/>
      <Field aria-labelledby={`${formId}-contexts-label`}>
        <FieldTitle id={`${formId}-contexts-label`}>{$("permissions.form.context.label")}</FieldTitle>
        {fields.map(({ id }, index) => (
          <div className="flex items-center gap-2" key={id}>
            <Input
              aria-label={$("permissions.form.context.key")}
              placeholder={$("permissions.form.context.key")}
              aria-invalid={!!form.formState.errors.contexts?.[index]?.key}
              {...form.register(`contexts.${index}.key`)}/>
            <Input
              aria-label={$("permissions.form.context.value")}
              placeholder={$("permissions.form.context.value")}
              aria-invalid={!!form.formState.errors.contexts?.[index]?.value}
              {...form.register(`contexts.${index}.value`)}/>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              aria-label={$("permissions.form.context.remove")}
              onClick={() => remove(index)}>
              <X />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => append({ key: "", value: "" })}>
          <Plus />
          {$("permissions.form.context.add")}
        </Button>
      </Field>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">{$("dialog.cancel")}</Button>
        </DialogClose>
        <Button type="submit" disabled={form.formState.isSubmitting}>{$("dialog.save")}</Button>
      </DialogFooter>
    </form>
  );
}

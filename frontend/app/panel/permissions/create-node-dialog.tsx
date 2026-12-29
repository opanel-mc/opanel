import type { LuckPermsGroup } from "@/lib/types";
import { useSWRConfig } from "swr";
import { type PropsWithChildren, useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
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
  addParent,
  addPermission,
  editMeta,
  getExpiry
} from "./permission-utils";

const types = {
  permission: $("permissions.nodes.permission"),
  inheritance: $("permissions.nodes.parent"),
  prefix: $("permissions.nodes.prefix"),
  suffix: $("permissions.nodes.suffix"),
  weight: $("permissions.groups.weight")
};

const formSchema = z.object({
  type: z.enum(["permission", "inheritance", "prefix", "suffix", "weight"]),
  content: z.string(),
  value: z.boolean(),
  number: z.string(),
  expiry: z.string().refine((value) => {
    const timestamp = getExpiry(value);
    return timestamp === undefined || timestamp * 1000 > Date.now();
  }, $("permissions.form.expiry.error")),
  contexts: z.array(z.object({
    key: z.string().trim().nonempty($("permissions.form.required")),
    value: z.string().trim().nonempty($("permissions.form.required"))
  }))
}).refine(({ type, content }) => type === "weight" || !!content.trim(), {
  path: ["content"], 
  message: $("permissions.form.required")
}).refine(({ type, number }) => (
  type === "permission" || type === "inheritance"
  || (/^-?\d+$/.test(number) && Number(number) >= -2147483648 && Number(number) <= 2147483647)
), { path: ["number"], message: $("permissions.form.integer") });

type CreateNodeDialogProps = {
  groupName: string
  groups: LuckPermsGroup[]
};

export function CreateNodeDialog({ children, ...props }: PropsWithChildren<CreateNodeDialogProps>) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto o-scrollbar">
        <CreateNodeForm {...props} onSaved={() => setOpen(false)}/>
      </DialogContent>
    </Dialog>
  );
}

function CreateNodeForm({
  groupName,
  groups,
  onSaved
}: CreateNodeDialogProps & {
  onSaved: () => void
}) {
  const { mutate } = useSWRConfig();
  const formId = useId();
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      type: "permission",
      content: "",
      value: true,
      number: "0",
      expiry: "",
      contexts: []
    }
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "contexts" });
  const type = form.watch("type");
  const parents = groups.filter(({ name }) => name !== groupName);

  const handleSubmit = async (values: z.infer<typeof formSchema>) => {
    const contexts = new Map<string, string[]>();
    for(const { key, value } of values.contexts) {
      const entries = contexts.get(key) ?? [];
      if(!entries.includes(value)) entries.push(value);
      contexts.set(key, entries);
    }
    const data = {
      contexts: Object.fromEntries(contexts),
      expiry: getExpiry(values.expiry)
    };

    let saved: boolean;
    if(values.type === "permission") {
      saved = await addPermission(groupName, { ...data, key: values.content.trim(), value: values.value });
    } else if(values.type === "inheritance") {
      saved = await addParent(groupName, values.content, data.contexts, data.expiry);
    } else {
      const key = (
        values.type === "weight"
        ? `weight.${Number(values.number)}`
        : `${values.type}.${Number(values.number)}.${values.content}`
      );
      saved = await editMeta(groupName, undefined, { ...data, key, value: true });
    }
    if(!saved) return;
    onSaved();
    mutate(isGroupKey);
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(handleSubmit)}>
      <DialogHeader>
        <DialogTitle>{$("permissions.nodes.add")}</DialogTitle>
        <DialogDescription className="break-all">{$("permissions.nodes.group", groupName)}</DialogDescription>
      </DialogHeader>
      <Controller
        control={form.control}
        name="type"
        render={({ field }) => (
          <Field>
            <FieldLabel htmlFor={`${formId}-type`}>{$("permissions.nodes.type")}</FieldLabel>
            <Select
              value={field.value}
              onValueChange={(value) => {
                field.onChange(value);
                form.resetField("content");
                form.resetField("number");
              }}>
              <SelectTrigger id={`${formId}-type`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(types).map(([key, label]) => (
                  <SelectItem value={key} key={key} disabled={key === "inheritance" && !parents.length}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}/>
      {type !== "weight" && (
        <Controller
          control={form.control}
          name="content"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${formId}-content`}>{types[type]}</FieldLabel>
              {
                type === "inheritance"
                ? (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id={`${formId}-content`} className="w-full" aria-invalid={fieldState.invalid}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {parents.map(({ name }) => <SelectItem value={name} key={name}>{name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )
                : (
                  <Input
                    id={`${formId}-content`}
                    autoComplete="off"
                    placeholder={type === "permission" ? "example.command" : undefined}
                    aria-invalid={fieldState.invalid}
                    {...field}/>
                )
              }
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
      {(type === "prefix" || type === "suffix" || type === "weight") && (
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

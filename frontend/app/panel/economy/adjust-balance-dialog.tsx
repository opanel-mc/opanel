import type { EconomyAccount } from "@/lib/types";
import { useSWRConfig } from "swr";
import { type PropsWithChildren, useContext, useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { EconomyContext } from "@/contexts/api-context";
import { googleSansCode } from "@/lib/fonts";
import { $ } from "@/lib/i18n";
import { ECONOMY_KEY, deposit, withdraw } from "./economy-utils";
import { cn } from "@/lib/utils";

function isValidAmount(value: string) {
  if(!/^\d*\.?\d+$/.test(value)) return false;
  const amount = Number(value);
  if(!Number.isFinite(amount) || amount <= 0) return false;

  // Avoid silently rounding the entered amount before it reaches Vault.
  const digits = (text: string) => text.replace(".", "").replace(/^0+|0+$/g, "");
  return digits(value) === digits(String(amount).split("e")[0]);
}

export function AdjustBalanceDialog({
  account,
  action,
  children,
  asChild
}: PropsWithChildren & {
  account: Extract<EconomyAccount, { status: "AVAILABLE" }>
  action: "deposit" | "withdraw"
  asChild?: boolean
}) {
  const { mutate } = useSWRConfig();
  const { currencyUnit, fractionalDigits, refreshing } = useContext(EconomyContext)!;
  const [dialogOpen, setDialogOpen] = useState(false);
  const formId = useId();
  const unitId = currencyUnit ? `${formId}-unit` : undefined;
  const formSchema = z.object({
    amount: z.string().trim().refine(isValidAmount, $("economy.form.amount.invalid")).refine((value) => {
      const fraction = value.split(".")[1] ?? "";
      return fractionalDigits < 0 || fraction.replace(/0+$/, "").length <= fractionalDigits;
    }, $("economy.form.amount.precision", fractionalDigits))
  });
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    mode: "onChange",
    defaultValues: { amount: "" }
  });
  const { isSubmitting } = form.formState;
  const name = account.name ?? account.uuid;
  const title = action === "deposit" ? $("economy.deposit") : $("economy.withdraw");

  const handleOpenChange = (open: boolean) => {
    if(isSubmitting) return;
    if(open) form.reset();
    setDialogOpen(open);
  };

  const handleSubmit = async ({ amount }: z.infer<typeof formSchema>) => {
    if(refreshing) return;
    const success = (
      action === "deposit"
      ? await deposit(account.uuid, Number(amount))
      : await withdraw(account.uuid, Number(amount))
    );
    if(!success) return;
    toast.success(action === "deposit" ? $("economy.deposit.success", name) : $("economy.withdraw.success", name));
    setDialogOpen(false);
    mutate(ECONOMY_KEY);
  };

  return (
    <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild={asChild}>{children}</DialogTrigger>
      <DialogContent showCloseButton={!isSubmitting} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(handleSubmit)}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="wrap-anywhere">
              {$("economy.adjust.description", name, account.formattedBalance)}
            </DialogDescription>
          </DialogHeader>
          <Controller
            control={form.control}
            name="amount"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={formId}>{$("economy.form.amount.label")}</FieldLabel>
                <InputGroup>
                  {currencyUnit && (
                    <InputGroupAddon className="max-w-1/2">
                      <InputGroupText
                        id={unitId}
                        className={cn("block truncate", googleSansCode.className)}
                        title={currencyUnit}>
                        {currencyUnit}
                      </InputGroupText>
                    </InputGroupAddon>
                  )}
                  <InputGroupInput
                    id={formId}
                    aria-invalid={fieldState.invalid}
                    aria-describedby={fieldState.invalid ? `${formId}-error` : unitId}
                    className={googleSansCode.className}
                    inputMode="decimal"
                    autoComplete="off"
                    disabled={isSubmitting}
                    {...field}/>
                </InputGroup>
                {fieldState.invalid && (
                  <FieldError id={`${formId}-error`} errors={[fieldState.error]}/>
                )}
              </Field>
            )}/>
          <DialogFooter className="flex flex-row *:flex-1 [&_button]:cursor-pointer">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={isSubmitting}>{$("dialog.cancel")}</Button>
            </DialogClose>
            <Button type="submit" variant={action === "deposit" ? "default" : "destructive"} disabled={isSubmitting || refreshing}>
              {isSubmitting && <Spinner />}
              {title}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

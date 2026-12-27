"use client";

import type { OidcConfigResponse } from "@/lib/types";
import { Suspense, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Info, KeyRound } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Field, FieldLabel, FieldError } from "@/components/ui/field";
import { apiUrl, sendGetRequest, sendPostRequest } from "@/lib/api";
import { Brand } from "@/components/logo";
import { PasswordInput } from "@/components/password-input";
import { Alert } from "@/components/alert";
import { Spinner } from "@/components/ui/spinner";
import { copyrightInfo } from "@/lib/global";
import { $ } from "@/lib/i18n";
import { Text } from "@/components/i18n-text";
import { useKeydown } from "@/hooks/use-keydown";
import { useCheckAuth } from "@/hooks/use-check-auth";
import { doAutoUpdateCheck, resetUpdateCheckInfo } from "@/lib/update";
import { resetBulletinCheckState } from "@/lib/bulletin";
import { OidcBindDialog } from "./oidc-bind-dialog";
import { emitter } from "@/lib/emitter";

function LoginContent() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

const formSchema = z.object({
  accessKey: z.string().nonempty($("login.form.input.empty")),
});

export default function Login() {
  return <LoginContent />;
}

function LoginForm() {
  const { push } = useRouter();
  const searchParams = useSearchParams();
  const formId = useId();
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      accessKey: ""
    }
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [banned, setBanned] = useState<boolean>(false);

  // OIDC state
  const [oidcConfig, setOidcConfig] = useState<OidcConfigResponse | null>(null);
  const [oidcBindOpen, setOidcBindOpen] = useState<boolean>(false);
  const [oidcError, setOidcError] = useState<boolean>(false);

  // Fetch OIDC config
  const fetchOidcConfig = async () => {
    try {
      const res = await sendGetRequest<OidcConfigResponse>("/api/auth/oidc/config", false);
      setOidcConfig({ enabled: res.enabled, displayName: res.displayName });
    } catch {
      setOidcConfig({ enabled: false });
    }
  };

  const handlePostLogin = () => {
    resetUpdateCheckInfo();
    resetBulletinCheckState();
    doAutoUpdateCheck();
    push("/panel/dashboard");
  };

  const handleLogin = async () => {
    const accessKey = form.getValues("accessKey");
    if(accessKey.length === 0) {
      form.setError("accessKey", { message: $("login.form.input.empty") });
      return;
    }

    setLoading(true);

    try {
      await sendPostRequest("/api/auth", { accessKey });
      handlePostLogin();
    } catch (e: any) {
      setLoading(false);
      switch(e.status) {
        case 400:
        case 401:
          form.setError("accessKey", { message: $("login.form.input.incorrect") });
          break;
        case 403:
          setBanned(true);
          form.setError("accessKey", { message: $("login.form.input.temporarily-banned") });
          break;
        default:
          form.setError("accessKey", { message: e.message });
          break;
      }
    }
  };

  const handleOidcLogin = () => {
    resetBulletinCheckState();
    window.location.href = apiUrl + "/api/auth/oidc/login";
  };

  // Fetch OIDC config on mount
  useEffect(() => {
    fetchOidcConfig();
  }, []);

  // Handle OIDC callback query params
  useEffect(() => {
    if(searchParams.get("oidc-error") === "true") {
      setOidcError(true);
    }
    if(searchParams.get("oidc-bind") === "true") {
      setOidcBindOpen(true);
    }
  }, [searchParams]);

  useCheckAuth(
    () => push("/panel/dashboard"),
    () => emitter.emit("loading-done")
  );

  useKeydown("Enter", {}, () => {
    if(!oidcConfig?.enabled) handleLogin();
  });

  const isOidc = oidcConfig?.enabled;

  return (
    <div className="flex flex-col">
      <div className="mb-8 flex flex-col items-center gap-8">
        <Brand className="[&_svg]:w-72"/>
        <p className="text-lg text-muted-foreground">{$("login.title")}</p>
      </div>
      <Card className="w-96">
        <CardHeader>
          <CardTitle className="mb-1 flex items-center gap-2">
            <KeyRound />
            <span>{$("login.form.title")}</span>
          </CardTitle>
          {
            isOidc
            ? (
              <CardDescription>
                {$("login.form.oidc-description", oidcConfig.displayName || "OIDC")}
              </CardDescription>
            )
            : (
              <CardDescription>
                {$("login.form.description")}
              </CardDescription>
            )
          }
        </CardHeader>
        <CardContent>
          {
            oidcConfig === null
            ? (
              <div className="py-4 flex justify-center">
                <Spinner />
              </div>
            )
            : isOidc
            ? (
              <div className="flex flex-col gap-3">
                {oidcError && (
                  <p className="text-sm text-destructive text-center">
                    {$("login.oidc.error")}
                  </p>
                )}
                <Button
                  className="w-full cursor-pointer"
                  variant="outline"
                  onClick={handleOidcLogin}>
                  {$("login.oidc.button", oidcConfig.displayName || "OIDC")}
                </Button>
              </div>
            )
            : (
              <form onSubmit={(e) => e.preventDefault()} suppressHydrationWarning>
                <Controller
                  control={form.control}
                  name="accessKey"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <div className="flex justify-between">
                        <FieldLabel htmlFor={`${formId}-${field.name}`}>{$("login.form.input.label")}</FieldLabel>
                        <Alert
                          title={$("login.reset.title")}
                          description={(
                            <>
                              <Text id="login.reset.content.line1"/>
                              <br /><br />
                              <span>
                                <Text id="login.reset.content.line2"/>
                                <Link href="https://opanel.cn/docs/quick-start#%E4%BD%BF%E7%94%A8" target="_blank" rel="noopener noreferrer">https://opanel.cn/docs/quick-start#使用</Link>
                              </span>
                              <br />
                              <span>
                                <Text id="login.reset.content.line3"/>
                                <Link href="https://opanel.cn/docs/configuration" target="_blank" rel="noopener noreferrer">https://opanel.cn/docs/configuration</Link>
                              </span>
                            </>
                          )}
                          asChild
                          cancellable={false}>
                          <span className="text-right text-sm text-muted-foreground cursor-pointer">
                            {$("login.form.input.forgot-access-key")}
                          </span>
                        </Alert>
                      </div>
                      <PasswordInput
                        id={`${formId}-${field.name}`}
                        aria-invalid={fieldState.invalid}
                        aria-describedby={fieldState.invalid ? `${formId}-${field.name}-error` : undefined}
                        placeholder={$("login.form.input.placeholder")}
                        autoFocus
                        {...field}/>
                      {fieldState.invalid && (
                        <FieldError id={`${formId}-${field.name}-error`} errors={[fieldState.error]}/>
                      )}
                    </Field>
                  )}/>
              </form>
            )
          }
        </CardContent>
        {(!isOidc && oidcConfig !== null) && (
          <CardFooter>
            <Button
              className="w-full cursor-pointer"
              disabled={loading || banned}
              onClick={() => handleLogin()}>
              {loading && <Spinner />}
              {$("login.form.enter")}
            </Button>
          </CardFooter>
        )}
      </Card>
      <div className="mt-2 px-2 flex justify-between items-center text-sm">
        <span className="text-muted-foreground">{copyrightInfo}</span>
        <Button variant="link" size="sm" asChild>
          <Link href="/about">
            <Info />
            {$("login.footer.about")}
          </Link>
        </Button>
      </div>
      <OidcBindDialog
        open={oidcBindOpen}
        onOpenChange={setOidcBindOpen}
        onSuccess={handlePostLogin}/>
    </div>
  );
}

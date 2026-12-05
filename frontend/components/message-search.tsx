import { useId, useRef } from "react";
import { CaseSensitive, Regex, TextSearch } from "lucide-react";
import { useKeydown } from "@/hooks/use-keydown";
import { googleSansCode } from "@/lib/fonts";
import { $ } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "./ui/input-group";

export function MessageSearch({
  placeholder, maxLength, invalidRegex = false, searchString, setSearchString, searchCaseSensitive, setSearchCaseSensitive, searchRegexMode, setSearchRegexMode
}: {
  placeholder: string
  maxLength?: number
  invalidRegex?: boolean
  searchString: string
  setSearchString: (value: string) => void
  searchCaseSensitive: boolean
  setSearchCaseSensitive: (value: boolean) => void
  searchRegexMode?: boolean
  setSearchRegexMode?: (value: boolean) => void
}) {
  const errorId = useId();
  const searchInputRef = useRef<HTMLInputElement>(null);
  useKeydown("a", { ctrl: true }, () => searchInputRef.current?.select());
  return (
    <div>
      <InputGroup className="h-6 rounded-sm">
        <InputGroupAddon className="pl-2">
          <TextSearch />
        </InputGroupAddon>
        <InputGroupInput
          autoFocus
          aria-label={placeholder}
          aria-invalid={invalidRegex}
          aria-describedby={invalidRegex ? errorId : undefined}
          placeholder={placeholder}
          maxLength={maxLength}
          value={searchString}
          onChange={(e) => setSearchString(e.target.value)}
          className={cn("px-2 text-xs!", googleSansCode.className)}
          ref={searchInputRef}/>
        <InputGroupAddon align="inline-end" className="pr-2 gap-0 *:px-1.5!">
          <InputGroupButton
            aria-label={$("search.case-sensitive")}
            aria-pressed={searchCaseSensitive}
            onClick={() => {
              setSearchCaseSensitive(!searchCaseSensitive);
              searchInputRef.current?.focus();
            }}
            className={cn("cursor-pointer transition-none hover:text-muted-foreground hover:bg-transparent!", searchCaseSensitive && "text-theme hover:text-theme")}>
            <CaseSensitive className="size-4"/>
          </InputGroupButton>
          {setSearchRegexMode && (
            <InputGroupButton
              aria-label={$("search.regex")}
              aria-pressed={searchRegexMode}
              onClick={() => {
                setSearchRegexMode(!searchRegexMode);
                searchInputRef.current?.focus();
              }}
              className={cn("cursor-pointer transition-none hover:text-muted-foreground hover:bg-transparent!", searchRegexMode && "text-theme hover:text-theme")}>
              <Regex />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
      {invalidRegex && <p id={errorId} role="alert" className="mt-1 text-xs text-destructive">{$("search.error.invalid-regex")}</p>}
    </div>
  );
}

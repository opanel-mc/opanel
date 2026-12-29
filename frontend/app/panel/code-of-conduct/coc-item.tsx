import { File, Trash } from "lucide-react";
import { Alert } from "@/components/alert";
import { Button } from "@/components/ui/button";
import { sendDeleteRequest, toastError } from "@/lib/api";
import { $ } from "@/lib/i18n";
import { FilesEditorSidebarListItem } from "@/components/ui/files-editor";

export function CodeOfConductItem({
  lang,
  isActive,
  onClick,
  onDelete
}: {
  lang: string
  isActive: boolean
  onClick?: () => void
  onDelete: () => void
}) {
  const handleDelete = async () => {
    try {
      await sendDeleteRequest(`/api/control/code-of-conduct?lang=${lang}`);
      onDelete();
    } catch (e: any) {
      toastError(e, $("coc.item.delete.error", lang), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")],
        [503, $("coc.error.503")]
      ]);
    }
  };

  return (
    <FilesEditorSidebarListItem
      className="justify-between"
      isActive={isActive}
      onClick={() => onClick && onClick()}>
      <div className="flex items-center gap-2">
        <File />
        <span className="text-sm">{lang +".txt"}</span>
      </div>
      <Alert
        title={$("coc.item.delete.alert.title", lang)}
        description={$("coc.item.delete.alert.description")}
        onAction={() => handleDelete()}
        asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          title={$("coc.item.delete")}
          className="cursor-pointer">
          <Trash />
        </Button>
      </Alert>
    </FilesEditorSidebarListItem>
  );
}

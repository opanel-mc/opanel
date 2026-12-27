"use client";

import type {
  LuckPermsGroup,
  LuckPermsGroupResponse,
  LuckPermsGroupsResponse
} from "@/lib/types";
import { useContext, useEffect, useMemo, useState } from "react";
import {
  Plus, 
  RotateCw, 
  Search, 
  Shield, 
  ShieldCheck, 
  Trash2 
} from "lucide-react";
import { SubPage } from "../sub-page";
import { Alert } from "@/components/alert";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty";
import {
  FilesEditor,
  FilesEditorContent,
  FilesEditorSidebar,
  FilesEditorSidebarList,
  FilesEditorSidebarListItem
} from "@/components/ui/files-editor";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { VersionContext } from "@/contexts/api-context";
import { sendGetRequest, toastError } from "@/lib/api";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";
import { columns } from "./columns";
import { CreateGroupDialog } from "./create-group-dialog";
import { CreateNodeDialog } from "./create-node-dialog";
import { PermissionDetails } from "./permission-details";
import { createGroup, deleteGroup, getNodeRowId } from "./permission-utils";
import { cn } from "@/lib/utils";

export default function PermissionGroups() {
  const versionCtx = useContext(VersionContext);
  const [groups, setGroups] = useState<LuckPermsGroup[] | null>();
  const [selection, setSelection] = useState<string>();
  const [search, setSearch] = useState("");
  const [groupDetails, setGroupDetails] = useState(new Map<string, LuckPermsGroupResponse["group"] | null>());
  const keyword = search.trim().toLowerCase();
  const filteredGroups = (groups ?? []).filter(({ name, displayName }) => (
    name.toLowerCase().includes(keyword) || displayName?.toLowerCase().includes(keyword)
  ));
  const currentGroup = filteredGroups.find(({ name }) => name === selection) ?? filteredGroups[0];
  const details = currentGroup && groupDetails.get(currentGroup.name);
  const nodes = useMemo(() => {
    if(!details) return [];
    return [
      ...details.nodes.map((node) => ({ ...node, source: undefined, groupName: details.name })),
      ...details.inheritedNodes
    ];
  }, [details]);

  const fetchGroupList = async () => {
    try {
      const res = await sendGetRequest<LuckPermsGroupsResponse>("/api/luckperms/groups");
      setGroups(res.groups);
      setGroupDetails(new Map());
    } catch (e: any) {
      setGroups(null);
      toastError(e, $("permissions.fetch.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")],
        [503, $("permissions.error.503")]
      ]);
    } finally {
      emitter.emit("loading-done");
    }
  };

  const fetchGroup = async (name: string) => {
    try {
      const res = await sendGetRequest<LuckPermsGroupResponse>(`/api/luckperms/groups/${encodeURIComponent(name)}`);
      setGroupDetails((current) => new Map(current).set(name, res.group));
    } catch (e: any) {
      setGroupDetails((current) => new Map(current).set(name, null));
      toastError(e, $("permissions.fetch.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")],
        [503, $("permissions.error.503")]
      ]);
    }
  };

  const handleCreateGroup = async (name: string) => {
    if(!(await createGroup(name))) return false;
    setSearch("");
    setSelection(name.toLowerCase());
    return true;
  };

  const handleDeleteGroup = async (name: string) => {
    if(await deleteGroup(name)) {
      setSelection((current) => current === name ? undefined : current);
    }
  };

  useEffect(() => {
    if(!versionCtx) return;
    if(!versionCtx.luckPerms) {
      emitter.emit("loading-done");
      return;
    }

    fetchGroupList();
    emitter.on("refresh-data", fetchGroupList);
    return () => {
      emitter.off("refresh-data", fetchGroupList);
    };
  }, [versionCtx]);

  useEffect(() => {
    if(currentGroup) fetchGroup(currentGroup.name);
  }, [currentGroup]);

  if(!versionCtx || (versionCtx.luckPerms && groups === undefined)) return <></>;

  return (
    <SubPage
      title={$("permissions.title")}
      description={$("permissions.description")}
      category={$("sidebar.management")}
      icon={<ShieldCheck />}
      pageClassName="min-lg:min-h-0"
      className="flex-1 min-h-0">
      {
        versionCtx.luckPerms && groups
        ? (
          <FilesEditor className="max-lg:h-auto min-lg:min-h-72">
            <FilesEditorSidebar className="min-w-0 min-lg:h-full max-lg:flex-none max-lg:max-h-56">
              <div className="shrink-0 flex gap-2">
                <InputGroup>
                  <InputGroupAddon>
                    <Search />
                  </InputGroupAddon>
                  <InputGroupInput
                    value={search}
                    aria-label={$("permissions.groups.search.placeholder")}
                    placeholder={$("permissions.groups.search.placeholder")}
                    onChange={(e) => setSearch(e.target.value)}/>
                </InputGroup>
                <Button
                  variant="ghost"
                  size="icon"
                  className="cursor-pointer"
                  title={$("permissions.action.refresh")}
                  aria-label={$("permissions.action.refresh")}
                  onClick={() => emitter.emit("refresh-data")}>
                  <RotateCw />
                </Button>
              </div>
              <FilesEditorSidebarList className="o-scrollbar">
                {filteredGroups.map(({ name, displayName }) => (
                  <FilesEditorSidebarListItem
                    key={name}
                    className="p-0 shrink-0"
                    isActive={currentGroup.name === name}>
                    <button
                      type="button"
                      className="w-full h-full px-3 flex items-center gap-2 cursor-pointer"
                      aria-pressed={currentGroup.name === name}
                      onClick={() => setSelection(name)}>
                      <Shield className="shrink-0"/>
                      <span className="truncate">{name}</span>
                      {(displayName && displayName !== name) && (
                        <span className="text-xs text-muted-foreground truncate">{displayName}</span>
                      )}
                    </button>
                  </FilesEditorSidebarListItem>
                ))}
              </FilesEditorSidebarList>
              <CreateGroupDialog onCreate={handleCreateGroup}>
                <Button variant="outline" size="sm" className="cursor-pointer">
                  <Plus />
                  {$("permissions.groups.create")}
                </Button>
              </CreateGroupDialog>
            </FilesEditorSidebar>
            <FilesEditorContent
              key={currentGroup?.name}
              className="min-w-0 max-lg:min-h-0 max-lg:flex-col justify-start min-lg:[&>div]:min-h-0 min-lg:[&>div]:flex-1">
              {
                !currentGroup
                ? <p className="m-auto p-4 text-center text-sm text-muted-foreground">{$("permissions.groups.empty")}</p>
                : details === undefined
                ? <Spinner className="m-auto"/>
                : !details
                ? <p className="p-4 text-sm text-muted-foreground">{$("permissions.fetch.error")}</p>
                : (
                  <>
                    <PermissionDetails holder={details}>
                      <CreateNodeDialog groupName={details.name} groups={groups}>
                        <Button size="sm" className="cursor-pointer">
                          <Plus />
                          {$("permissions.nodes.add")}
                        </Button>
                      </CreateNodeDialog>
                      <Alert
                        title={$("permissions.groups.delete.confirm", details.name)}
                        description={$("permissions.groups.delete.description")}
                        onAction={() => handleDeleteGroup(details.name)}
                        asChild>
                        <Button
                          variant="destructive"
                          size="icon-sm"
                          className="cursor-pointer"
                          title={$("permissions.groups.delete")}
                          aria-label={$("permissions.groups.delete")}
                          disabled={details.name === "default"}>
                          <Trash2 />
                        </Button>
                      </Alert>
                    </PermissionDetails>
                    <DataTable
                      columns={columns}
                      data={nodes}
                      getRowId={getNodeRowId}
                      className={cn("min-lg:flex-1 border-0 rounded-none min-lg:overflow-y-auto o-scrollbar", nodes.length > 0 && "[&_table]:border-b")}
                      pagination={nodes.length > 20}
                      fallbackMessage={$("permissions.nodes.empty")}/>
                  </>
                )
              }
            </FilesEditorContent>
          </FilesEditor>
        )
        : (
          <Empty className="h-full border border-solid rounded-md">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldCheck />
              </EmptyMedia>
              <EmptyTitle>{versionCtx.luckPerms ? $("permissions.fetch.error") : $("permissions.error.503")}</EmptyTitle>
            </EmptyHeader>
            {versionCtx.luckPerms && (
              <Button variant="outline" className="cursor-pointer" onClick={fetchGroupList}>
                <RotateCw />
                {$("permissions.action.refresh")}
              </Button>
            )}
          </Empty>
        )
      }
    </SubPage>
  );
}

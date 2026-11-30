import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@hyakki/contracts";
import { StackActions, useNavigation, usePreventRemove } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { scopedProjectKey } from "../../lib/scopedEntities";
import { uuidv4 } from "../../lib/uuid";
import { useProjects } from "../../state/entities";
import { environmentServerConfigsAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

export function CreateYokaiSheet() {
  const gt = useGT();
  const navigation = useNavigation();
  const configs = useAtomValue(environmentServerConfigsAtom);
  const projects = useProjects().filter(
    (project) =>
      project.archivedAt === null &&
      configs.get(project.environmentId)?.environment.capabilities.yokaiProfiles === true,
  );
  const [projectKey, setProjectKey] = useState<string | null>(() =>
    projects.length === 1 ? scopedProjectKey(projects[0]!.environmentId, projects[0]!.id) : null,
  );
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [saving, setSaving] = useState(false);
  const [id] = useState(uuidv4);
  const saved = useRef(false);
  const creating = useRef(false);
  const update = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const project = projects.find(
    (item) => scopedProjectKey(item.environmentId, item.id) === projectKey,
  );
  const config = project ? configs.get(project.environmentId) : undefined;
  const dirty = Boolean(name.trim() || role.trim());
  usePreventRemove(dirty || saving, ({ data }) => {
    if (saved.current) {
      navigation.dispatch(data.action);
      return;
    }
    if (saving) return;
    Dialog.alert(gt("Discard this new Yokai?"), gt("Your unsaved changes will be lost."), [
      { text: gt("Keep editing"), style: "cancel" },
      {
        text: gt("Discard changes"),
        style: "destructive",
        onPress: () => navigation.dispatch(data.action),
      },
    ]);
  });
  return (
    <View className="flex-1 bg-sheet">
      <SheetHeader title={gt("New Yokai")} onClose={() => navigation.goBack()} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="gap-4 px-5 pb-10 pt-4"
      >
        <Text className="text-sm text-foreground-muted">
          {gt(
            "Choose a project, then give your Yokai a name and role. You can configure its instructions and tools next.",
          )}
        </Text>
        <View className="gap-2">
          <Text className="text-base font-hyakki-medium text-foreground">{gt("Project")}</Text>
          {projects.length === 0 ? (
            <Text className="text-sm text-foreground-muted">
              {gt("Add a project to create a Yokai.")}
            </Text>
          ) : (
            projects.map((item) => {
              const key = scopedProjectKey(item.environmentId, item.id);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: key === projectKey }}
                  disabled={saving}
                  onPress={() => setProjectKey(key)}
                  className={`min-h-11 rounded-xl p-3 ${key === projectKey ? "bg-accent" : "bg-card"}`}
                >
                  <Text className="text-sm text-foreground">{item.title}</Text>
                  <Text className="text-xs text-foreground-muted">
                    {configs.get(item.environmentId)?.environment.label ?? item.environmentId}
                  </Text>
                </Pressable>
              );
            })
          )}
        </View>
        <Text className="text-sm text-foreground-muted">{gt("Name")}</Text>
        <AppTextInput
          accessibilityLabel={gt("Name")}
          value={name}
          onChangeText={setName}
          maxLength={80}
          editable={!saving}
          className="min-h-11 rounded-xl border-continuous bg-card px-3 py-2 text-base text-foreground"
        />
        <Text className="text-sm text-foreground-muted">{gt("Role")}</Text>
        <AppTextInput
          accessibilityLabel={gt("Role")}
          value={role}
          onChangeText={setRole}
          maxLength={160}
          editable={!saving}
          className="min-h-11 rounded-xl border-continuous bg-card px-3 py-2 text-base text-foreground"
        />
        {config && config.settings.yokais.length >= 100 ? (
          <Text className="text-sm text-foreground-muted">
            {gt("This environment has the maximum of 100 Yokais.")}
          </Text>
        ) : null}
        <CreateAction
          environmentId={project?.environmentId}
          label={gt("Create Yokai")}
          disabled={
            !project || !name.trim() || saving || (config?.settings.yokais.length ?? 100) >= 100
          }
          onPress={() => {
            if (!project || creating.current) return;
            creating.current = true;
            void (async () => {
              setSaving(true);
              const result = await update({
                environmentId: project.environmentId,
                input: {
                  patch: {
                    upsertYokai: {
                      id,
                      name: name.trim(),
                      role: role.trim(),
                      description: "",
                      instructions: "",
                      projectId: project.id,
                      threadId: null,
                      modelSelection: null,
                    },
                  },
                },
              });
              setSaving(false);
              creating.current = false;
              if (
                result._tag !== "Success" ||
                !result.value.yokais.some((item) => item.id === id)
              ) {
                Dialog.alert(gt("Could not save changes. Try again."));
                return;
              }
              saved.current = true;
              navigation.dispatch(
                StackActions.replace("YokaiSettings", {
                  environmentId: project.environmentId,
                  yokaiId: id,
                }),
              );
            })();
          }}
        />
      </ScrollView>
    </View>
  );
}

function CreateAction({
  environmentId,
  ...props
}: {
  environmentId: EnvironmentId | undefined;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return environmentId ? (
    <AuthorizedCreateAction environmentId={environmentId} {...props} />
  ) : (
    <Button {...props} disabled />
  );
}

function AuthorizedCreateAction({
  environmentId,
  ...props
}: {
  environmentId: EnvironmentId;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const gt = useGT();
  const allowed = useAtomValue(serverEnvironment.updateSettings.permissionAtom(environmentId));
  return (
    <View className="gap-2">
      <Button {...props} disabled={props.disabled || !allowed} />
      {!allowed ? (
        <Text className="text-sm text-foreground-muted">
          {gt("This connection can view Yokais but cannot change them.")}
        </Text>
      ) : null}
    </View>
  );
}

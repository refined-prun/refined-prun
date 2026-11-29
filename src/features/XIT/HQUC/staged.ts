export interface StagedHqAct {
  pkg: UserData.ActionPackageData;
}

export const stagedHqAct = ref<StagedHqAct | undefined>(undefined);

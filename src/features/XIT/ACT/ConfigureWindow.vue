<script setup lang="ts">
import { ActionPackageConfig } from '@src/features/XIT/ACT/shared-types';
import { configurableValue } from '@src/features/XIT/ACT/shared-types';
import { deserializeStorage } from '@src/features/XIT/ACT/actions/utils';
import SectionHeader from '@src/components/SectionHeader.vue';
import { act } from '@src/features/XIT/ACT/act-registry';

const { pkg, config } = defineProps<{
  pkg: UserData.ActionPackageData;
  config: ActionPackageConfig;
}>();

interface Block {
  name: string;
  component: Component;
  data: unknown;
  config: unknown;
  shipStore?: PrunApi.Store;
  cxBuyExchange?: string;
}

function cxBuyExchangeForGroup(group: string | undefined) {
  const cxBuy = pkg.actions.find(x => x.type === 'CX Buy' && x.group === group);
  if (cxBuy === undefined) {
    return undefined;
  }
  if (cxBuy.exchange !== configurableValue) {
    return cxBuy.exchange;
  }
  const actionConfig = config.actions[cxBuy.name!] as { exchange?: string } | undefined;
  return actionConfig?.exchange;
}

const blocks = computed(() => {
  const blocks = [] as Block[];
  for (const group of pkg.groups) {
    const info = act.getMaterialGroupInfo(group.type);
    if (!info || !info.configureComponent || !info.needsConfigure?.(group)) {
      continue;
    }
    const name = group.name!;
    let groupConfig = config.materialGroups[name];
    if (!groupConfig) {
      continue;
    }
    const mtraAction = pkg.actions.find(a => a.type === 'MTRA' && a.group === group.name);
    let shipStore: PrunApi.Store | undefined;
    if (mtraAction) {
      const mtraConfig = config.actions[mtraAction.name!] as { destination?: string } | undefined;
      const destRef =
        mtraAction.dest !== configurableValue ? mtraAction.dest : mtraConfig?.destination;
      const store = deserializeStorage(destRef);
      if (store?.type === 'SHIP_STORE') {
        shipStore = store;
      }
    }
    blocks.push({
      name: `[${name}]: ${info.type} Material Group`,
      component: info.configureComponent,
      data: group,
      config: groupConfig,
      shipStore,
    });
  }
  for (const action of pkg.actions) {
    const info = act.getActionInfo(action.type);
    if (!info || !info.configureComponent || !info.needsConfigure?.(action)) {
      continue;
    }
    const name = action.name!;
    let actionConfig = config.actions[name];
    if (!actionConfig) {
      continue;
    }
    blocks.push({
      name: `[${name}]: ${info.type} Action`,
      component: info.configureComponent,
      data: action,
      config: actionConfig,
      cxBuyExchange: action.type === 'MTRA' ? cxBuyExchangeForGroup(action.group) : undefined,
    });
  }
  return blocks;
});
</script>

<template>
  <div :class="$style.config">
    <template v-for="block in blocks" :key="block.name">
      <SectionHeader :class="$style.sectionHeader">{{ block.name }}</SectionHeader>
      <component
        :is="block.component"
        :data="block.data"
        :config="block.config"
        :ship-store="block.shipStore"
        :cx-buy-exchange="block.cxBuyExchange" />
    </template>
    <slot name="extra" />
  </div>
</template>

<style module>
.config {
  margin-top: 5px;
  margin-left: 4px;
  overflow-y: scroll;
  background-color: #23282b;
  border: 1px solid #2b485a;
  scrollbar-width: none;
}

.sectionHeader {
  margin-top: 2px;
  margin-bottom: 2px;
  margin-right: 4px;
}
</style>

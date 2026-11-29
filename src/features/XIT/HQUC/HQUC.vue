<script setup lang="ts">
import { calculateHQUpgradeMaterials } from '@src/core/hq';
import { companyStore } from '@src/infrastructure/prun-api/data/company';
import MaterialPurchaseTable from '@src/components/MaterialPurchaseTable.vue';
import { useTileState } from '@src/store/user-data-tiles';
import PrunButton from '@src/components/PrunButton.vue';
import Active from '@src/components/forms/Active.vue';
import Commands from '@src/components/forms/Commands.vue';
import NumberInput from '@src/components/forms/NumberInput.vue';
import PlanetSelector from '@src/components/forms/PlanetSelector.vue';
import { showBuffer } from '@src/infrastructure/prun-ui/buffers';
import { hqActPackage, hqUpgradeMaterialRecord } from '@src/features/XIT/HQUC/hq-act-package';
import { stagedHqAct } from '@src/features/XIT/HQUC/staged';

const from = useTileState('from', companyStore.value?.headquarters.level ?? 1);
const to = useTileState('to', from.value + 1);
const destination = useTileState('destination', '');

const materials = computed(() => calculateHQUpgradeMaterials(from.value, to.value));
const materialRecord = computed(() => hqUpgradeMaterialRecord(materials.value));
const canStart = computed(
  () => destination.value !== '' && Object.keys(materialRecord.value).length > 0,
);

function reset() {
  from.value = companyStore.value?.headquarters.level ?? 1;
  to.value = from.value + 1;
}

function startHqAct() {
  if (!canStart.value) {
    return;
  }
  const pkg = hqActPackage({
    from: from.value,
    to: to.value,
    destination: destination.value,
    materials: materialRecord.value,
  });
  // Detach from the calculator so a later From/To edit cannot change a run
  // that has already been staged.
  stagedHqAct.value = { pkg: JSON.parse(JSON.stringify(pkg)) };
  showBuffer('XIT HQACT');
}
</script>

<template>
  <form @submit.prevent>
    <Active label="From">
      <NumberInput v-model="from" />
    </Active>
    <Active label="To">
      <NumberInput v-model="to" />
    </Active>
    <Active
      label="Base"
      tooltip="Destination base. HQACT buys the materials at a commodity exchange and sends them here.">
      <PlanetSelector v-model="destination" />
    </Active>
    <Commands>
      <PrunButton primary @click="reset">RESET</PrunButton>
      <PrunButton
        primary
        :disabled="!canStart"
        data-tooltip="Buy the HQ upgrade materials and send them to the selected base"
        @click="startHqAct">
        HQACT
      </PrunButton>
    </Commands>
  </form>
  <MaterialPurchaseTable :materials="materials" />
</template>

<script setup lang="ts">
import ExecuteActionPackage from '@src/features/XIT/ACT/ExecuteActionPackage.vue';
import { stagedHqAct } from '@src/features/XIT/HQUC/staged';
import { useMinBufferHeight } from '@src/hooks/use-min-buffer-height';

useMinBufferHeight();
</script>

<template>
  <div v-if="!stagedHqAct">Nothing staged. Open XIT HQUC, pick a base, and press HQACT.</div>
  <ExecuteActionPackage v-else :pkg="stagedHqAct.pkg" />
</template>

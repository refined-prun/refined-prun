import '@src/features/XIT/ACT/actions/cx-buy/cx-buy';
import '@src/features/XIT/ACT/actions/mtra/mtra';
import '@src/features/XIT/ACT/material-groups/manual/manual';

import HqActWindow from '@src/features/XIT/HQUC/HqActWindow.vue';

xit.add({
  command: 'HQACT',
  name: 'HQ UPGRADE',
  description: 'Buys HQ upgrade materials at a commodity exchange and sends them to a chosen base.',
  component: () => HqActWindow,
});

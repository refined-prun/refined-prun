import { setHideAutoLoanFulfill } from '@src/core/contract-conditions';

function init() {
  setHideAutoLoanFulfill(true);
}

features.add(
  import.meta.url,
  init,
  'Hides the added fulfill button on loan repayment conditions marked (auto).',
);

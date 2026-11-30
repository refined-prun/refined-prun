import { afterEach, describe, expect, it, vi } from 'vitest';
import { balancesStore } from '@src/infrastructure/prun-api/data/balances';
import {
  isAutoLoanRepayment,
  isFulfillable,
  setHideAutoLoanFulfill,
  showAddedFulfillButton,
} from '@src/core/contract-conditions';

afterEach(() => {
  setHideAutoLoanFulfill(false);
  vi.restoreAllMocks();
});

function condition(
  type: PrunApi.ContractConditionType,
  extra?: Partial<PrunApi.ContractCondition>,
): PrunApi.ContractCondition {
  return {
    type,
    id: 'c1',
    party: 'CUSTOMER',
    index: 0,
    status: 'PENDING',
    dependencies: [],
    deadlineDuration: null,
    deadline: null,
    ...extra,
  };
}

function closed(conditions: PrunApi.ContractCondition[]): PrunApi.Contract {
  return {
    id: 'k',
    localId: 'ABC',
    date: 0 as unknown as PrunApi.DateTime,
    party: 'CUSTOMER',
    partner: { name: 'Partner' },
    status: 'CLOSED',
    conditions,
    extensionDeadline: null,
    canExtend: false,
    canRequestTermination: false,
    dueDate: null,
    name: null,
    preamble: null,
    terminationSent: false,
    terminationReceived: false,
    agentContract: false,
    relatedContracts: [],
    contractType: null,
  };
}

function withFunds() {
  vi.spyOn(balancesStore, 'getById').mockReturnValue({ currency: 'CIS', amount: 1000 });
}

describe('isAutoLoanRepayment', () => {
  it('matches a loan installment', () => {
    expect(isAutoLoanRepayment(condition('LOAN_INSTALLMENT'))).toBe(true);
  });

  it('does not match a loan payout', () => {
    expect(isAutoLoanRepayment(condition('LOAN_PAYOUT'))).toBe(false);
  });

  it('does not match a payment', () => {
    expect(isAutoLoanRepayment(condition('PAYMENT'))).toBe(false);
  });

  it('does not match a missing condition', () => {
    expect(isAutoLoanRepayment(undefined)).toBe(false);
    expect(isAutoLoanRepayment(null)).toBe(false);
  });
});

describe('showAddedFulfillButton', () => {
  it('hides a funded loan repayment when the feature is on', () => {
    withFunds();
    const repayment = condition('LOAN_INSTALLMENT', {
      total: { currency: 'CIS', amount: 10 },
    });
    const contract = closed([repayment]);
    expect(isFulfillable(contract, repayment)).toBe(true);
    setHideAutoLoanFulfill(true);
    expect(showAddedFulfillButton(contract, repayment)).toBe(false);
  });

  it('still shows a funded loan repayment when the feature is off', () => {
    withFunds();
    const repayment = condition('LOAN_INSTALLMENT', {
      total: { currency: 'CIS', amount: 10 },
    });
    const contract = closed([repayment]);
    expect(showAddedFulfillButton(contract, repayment)).toBe(true);
  });

  it('does not hide a funded payment when the feature is on', () => {
    withFunds();
    const payment = condition('PAYMENT', { amount: { currency: 'CIS', amount: 10 } });
    const contract = closed([payment]);
    setHideAutoLoanFulfill(true);
    expect(showAddedFulfillButton(contract, payment)).toBe(true);
  });

  it('does not hide a funded loan payout when the feature is on', () => {
    withFunds();
    const payout = condition('LOAN_PAYOUT', { amount: { currency: 'CIS', amount: 10 } });
    const contract = closed([payout]);
    setHideAutoLoanFulfill(true);
    expect(showAddedFulfillButton(contract, payout)).toBe(true);
  });
});

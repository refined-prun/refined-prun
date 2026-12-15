import $style from './nots-mark-all.module.css';
import fa from '@src/utils/font-awesome.module.css';
import { reachableAlerts } from '@src/core/alerts';
import { alertsStore } from '@src/infrastructure/prun-api/data/alerts';
import { revealBufferOffscreen, showBuffer } from '@src/infrastructure/prun-ui/buffers';
import { clickElement } from '@src/util';
import { waitUntil } from '@src/utils/wait';
import { waitNodeDisconnected } from '@src/utils/on-node-disconnected';
import { userData } from '@src/store/user-data';

const defaultActionLabels: Record<UserData.NotificationAction, string> = {
  MARK_AS_READ: 'Mark all as read',
  MARK_AS_SEEN: 'Mark all as seen',
};
const confirmationTimeout = 2000;

function actionLabel(action: UserData.NotificationAction) {
  return action === 'MARK_AS_SEEN'
    ? L.NotificationsPanel.link.markAllAsSeen()
    : L.NotificationsPanel.link.markAllAsRead();
}

function actionTooltip(action: UserData.NotificationAction) {
  const label = actionLabel(action) ?? defaultActionLabels[action];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function hasText(text: string | undefined) {
  return (x: Element) =>
    text !== undefined && x.textContent?.trim().toLowerCase() === text.trim().toLowerCase();
}

function findActionButton(root: Element, action: UserData.NotificationAction) {
  return _$$(root, C.Button.btn).find(hasText(actionLabel(action))) as
    | HTMLButtonElement
    | undefined;
}

function isButtonDisabled(button: HTMLButtonElement) {
  return button.disabled || button.classList.contains(C.Button.disabled);
}

async function waitForActionButton(root: Element, action: UserData.NotificationAction) {
  let button: HTMLButtonElement | undefined;
  await waitUntil(
    () => {
      button = findActionButton(root, action);
      return button !== undefined;
    },
    5000,
    50,
  );
  return button;
}

function isAlertDone(id: string, action: UserData.NotificationAction) {
  const alert = alertsStore.getById(id);
  if (!alert) {
    return true;
  }
  return action === 'MARK_AS_SEEN' ? alert.seen : alert.read;
}

async function markAllNotifications(action: UserData.NotificationAction, alertIds: string[]) {
  const done = ref(false);
  const bufferWindow = await showBuffer('NOTS', {
    force: true,
    autoClose: true,
    closeWhen: done,
  });
  try {
    revealBufferOffscreen(bufferWindow);
    const button = await waitForActionButton(bufferWindow, action);
    if (!button || isButtonDisabled(button)) {
      return;
    }

    await clickElement(button);
    await waitUntil(() => alertIds.some(x => isAlertDone(x, action)), confirmationTimeout, 50);
  } finally {
    done.value = true;
    await waitNodeDisconnected(bufferWindow);
  }
}

function init() {
  const running = ref(false);
  const action = computed(() => userData.settings.notifications.action);
  const tooltip = computed(() => actionTooltip(action.value));
  const pendingIds = computed(() =>
    (reachableAlerts.value ?? [])
      .filter(x => (action.value === 'MARK_AS_SEEN' ? !x.seen : !x.read))
      .map(x => x.id),
  );
  const disabled = computed(() => running.value || pendingIds.value.length === 0);

  async function onClick() {
    if (disabled.value) {
      return;
    }
    const currentAction = action.value;
    const alertIds = pendingIds.value;
    running.value = true;
    try {
      await markAllNotifications(currentAction, alertIds);
    } catch (error) {
      console.error(error);
    } finally {
      running.value = false;
    }
  }

  subscribe($$(document, C.AlertsHeadItem.container), alertsHeadItem => {
    const headItem = alertsHeadItem.closest(`.${C.HeadItem.container}`) ?? alertsHeadItem;
    const target = headItem.closest(`.${C.AlertsHeadItem.container}`) ?? headItem;
    createFragmentApp(() => (
      <button
        type="button"
        class={[
          C.HeadItem.container,
          C.type.typeRegular,
          $style.button,
          disabled.value ? C.HeadItem.disabled : C.HeadItem.link,
        ]}
        disabled={disabled.value}
        data-tooltip={tooltip.value}
        data-tooltip-position="bottom"
        onClick={onClick}>
        <span class={[C.HeadItem.label, fa.solid]}>{'\uf00c'}</span>
        <span class={[C.HeadItem.indicator, C.HeadItem.indicatorSecondary]} />
      </button>
    )).after(target);
  });
}

features.add(
  import.meta.url,
  init,
  'Adds a button next to NOTS to mark all notifications as read or seen.',
);

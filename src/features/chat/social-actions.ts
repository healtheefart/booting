import type { AccessibilityActionEvent, AccessibilityActionInfo } from 'react-native';

import { reportStrings, socialStrings } from '@/src/features/social';

import { isServerRow, type ChatMessage } from './message-cache';

// 채팅 메시지의 리액션(SOC-R1)과 길게 누르기 메뉴(답장 CHAT-R19, 신고·차단 SOC-R5, R6). 서버에 저장된 메시지만 대상이다.

export const socialMessageIds = (messages: ChatMessage[]): string[] => messages.filter(isServerRow).map((m) => m.id);

export type MessageSocialActions = {
  onReact: () => void;
  /** 남의 메시지만: 길게 누르기 메뉴(신고·차단)를 연다 */
  onMenu?: () => void;
  /** 이 메시지에 답장(CHAT-R19). 서버에 저장된 메시지면 내 것·안내 메시지도 된다 */
  onReply?: () => void;
  /** 길게 누르기: 메뉴([답장], 남의 메시지면 [신고]·[차단])를 연다 */
  onLongPress?: () => void;
};

/** 화면 읽기(스크린 리더) 사용자가 길게 누르기 없이 쓰는 접근성 동작. 동작이 없으면 아무것도 더하지 않는다. */
export function socialAccessibility(actions: MessageSocialActions | undefined): {
  accessibilityActions?: AccessibilityActionInfo[];
  onAccessibilityAction?: (e: AccessibilityActionEvent) => void;
} {
  if (!actions) return {};
  return {
    accessibilityActions: [
      { name: 'react', label: socialStrings.actionReact },
      ...(actions.onReply ? [{ name: 'reply', label: socialStrings.reply }] : []),
      ...(actions.onMenu ? [{ name: 'menu', label: reportStrings.menuAction }] : []),
    ],
    onAccessibilityAction: (e) => {
      if (e.nativeEvent.actionName === 'react') actions.onReact();
      else if (e.nativeEvent.actionName === 'reply') actions.onReply?.();
      else if (e.nativeEvent.actionName === 'menu') actions.onMenu?.();
    },
  };
}

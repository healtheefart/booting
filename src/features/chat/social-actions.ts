import type { AccessibilityActionEvent, AccessibilityActionInfo } from 'react-native';

import { socialStrings } from '@/src/features/social';

import { isServerRow, type ChatMessage } from './message-cache';

// 채팅 메시지의 리액션·댓글(SOC-R1, R2). 서버에 저장된 메시지만 대상이다.

export const socialMessageIds = (messages: ChatMessage[]): string[] => messages.filter(isServerRow).map((m) => m.id);

/** 화면 읽기(스크린 리더) 사용자가 길게 누르기 없이 쓰는 접근성 동작. 동작이 없으면 아무것도 더하지 않는다. */
export function socialAccessibility(actions: { onReact: () => void; onComments: () => void } | undefined): {
  accessibilityActions?: AccessibilityActionInfo[];
  onAccessibilityAction?: (e: AccessibilityActionEvent) => void;
} {
  if (!actions) return {};
  return {
    accessibilityActions: [
      { name: 'react', label: socialStrings.actionReact },
      { name: 'comments', label: socialStrings.actionComments },
    ],
    onAccessibilityAction: (e) => {
      if (e.nativeEvent.actionName === 'react') actions.onReact();
      else if (e.nativeEvent.actionName === 'comments') actions.onComments();
    },
  };
}

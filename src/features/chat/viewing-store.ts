import { useEffect } from 'react';
import { create } from 'zustand';

// 지금 보고 있는 그룹 채팅(CHAT-R8). 앱이 켜져 있을 때 같은 그룹 채팅·활동 소식 알림을 띄우지 않는 데 쓴다.
// 기기 안 화면 상태라 저장하지 않는다.

type ViewingState = { groupId: string | null; setViewing: (groupId: string | null) => void };

export const useChatViewingStore = create<ViewingState>()((set) => ({
  groupId: null,
  setViewing: (groupId) => set({ groupId }),
}));

/** 알림 처리기처럼 React 밖에서 읽는다 */
export const viewingChatGroupId = (): string | null => useChatViewingStore.getState().groupId;

/**
 * 채팅이 보이는 동안 그룹 id를 기록하고, 사라지면 지운다(다른 그룹으로 바뀌었으면 건드리지 않는다).
 * 채팅 위에 다른 화면이 열려 화면 포커스가 없으면(`focused` false) 보는 중이 아니다.
 */
export function useViewingChat(groupId: string | null, focused: boolean): void {
  useEffect(() => {
    if (groupId === null || !focused) return;
    useChatViewingStore.getState().setViewing(groupId);
    return () => {
      if (useChatViewingStore.getState().groupId === groupId) useChatViewingStore.getState().setViewing(null);
    };
  }, [groupId, focused]);
}

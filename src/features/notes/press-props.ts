import type { PressableProps } from 'react-native';

/** 채팅 목록이 쪽지 말풍선에 붙이는 길게 누르기 메뉴와 화면 읽기 동작(CHAT-R19, SOC-R5, R6) */
export type NotePressProps = Pick<PressableProps, 'onLongPress' | 'accessibilityActions' | 'onAccessibilityAction'>;

import { Image, View } from 'react-native';

import { AppText, colors } from '@/components/ui';

import { strings } from './strings';
import type { ListRowView } from './view';

// 내 기록 목록 한 행(MY-R2, R7): 썸네일, 제목, 그룹 이름, 날짜·시각·입력값 요약. 올리는 중이면 표시한다.
export function RecordListItem({ view }: { view: ListRowView }) {
  return (
    <View
      accessible
      accessibilityLabel={view.a11y}
      style={{
        flexDirection: 'row',
        gap: 12,
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.bg,
      }}
    >
      {view.thumbUrl ? (
        <Image source={{ uri: view.thumbUrl }} style={{ width: 64, height: 64, borderRadius: 8 }} />
      ) : (
        <View style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: colors.border }} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText weight="bold">{view.title}</AppText>
        <AppText size={14} color={colors.muted}>
          {view.groupName}
        </AppText>
        <AppText size={14}>
          {view.dateLabel} {view.line}
        </AppText>
        {view.uploading ? (
          <AppText size={14} weight="bold" color={colors.primary}>
            {strings.uploading}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

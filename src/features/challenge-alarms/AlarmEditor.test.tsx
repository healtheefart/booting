import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { AppButton, AppText, AppTextInput } from '@/components/ui';
import { touch } from '@/src/lib/theme';

import { AlarmEditor } from './AlarmEditor';
import type { AlarmDraft } from './schema';
import { alarmStrings as s } from './strings';

// 렌더러 없이 컴포넌트 함수를 직접 불러 요소 트리만 본다(NotifySettings.test.tsx와 같은 방식).
type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function findAll(node: ReactNode, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, match, out);
    return out;
  }
  if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(node)) return out;
  const el = node as El;
  if (match(el)) out.push(el);
  findAll(el.props.children, match, out);
  return out;
}

const tree = (value: AlarmDraft, onChange = jest.fn()) => ({ el: AlarmEditor({ value, onChange }) as El, onChange });
const byRole = (el: El, role: string) => findAll(el, (e) => e.props.accessibilityRole === role);
const byLabel = (el: El, label: string) => findAll(el, (e) => e.props.accessibilityLabel === label);
const texts = (el: El) =>
  findAll(el, (e) => e.type === AppText).map((e) =>
    Array.isArray(e.props.children) ? e.props.children.join('') : e.props.children,
  );
const press = (e: El | undefined) => (e!.props.onPress as () => void)();
const minHeightOf = (e: El): number => {
  const style = StyleSheet.flatten(e.props.style as StyleProp<ViewStyle>);
  return Math.min(Number(style?.minHeight ?? 0), Number(style?.minWidth ?? 0));
};

const one: AlarmDraft = { alarms: [{ weekdays: [1], hour: '7', minute: '30' }], repeat: null };

describe('AlarmEditor', () => {
  it('CHL-R19: 안내 문구 "새벽 4시 전 알림은 전날 기록을 알려요"가 보인다', () => {
    expect(s.dawnNote).toBe('새벽 4시 전 알림은 전날 기록을 알려요');
    expect(texts(tree({ alarms: [], repeat: null }).el)).toContain('새벽 4시 전 알림은 전날 기록을 알려요');
    expect(texts(tree(one).el)).toContain('새벽 4시 전 알림은 전날 기록을 알려요');
  });

  it('CHL-R19: 알림 더하기는 3개에서 막힌다', () => {
    const { el, onChange } = tree(one);
    const add = byLabel(el, s.addLabel)[0]!;
    expect(add.type).toBe(AppButton);
    expect(add.props.disabled).toBe(false);
    press(add);
    expect(onChange).toHaveBeenLastCalledWith({
      alarms: [...one.alarms, { weekdays: [], hour: '', minute: '' }],
      repeat: null,
    });

    const three: AlarmDraft = {
      alarms: [1, 2, 3].map((d) => ({ weekdays: [d], hour: '8', minute: '0' })),
      repeat: null,
    };
    const full = tree(three);
    const addFull = byLabel(full.el, s.addLabel)[0]!;
    expect(addFull.props.disabled).toBe(true);
    press(addFull);
    expect(full.onChange).not.toHaveBeenCalled();
    expect(texts(full.el)).toContain(s.limitNote);
  });

  it('CHL-R19: 요일 칩 7개와 시·분 입력에 접근성 레이블이 있고, 칩은 터치 최소 크기다', () => {
    const { el, onChange } = tree(one);
    const chips = byRole(el, 'checkbox');
    expect(chips.map((c) => c.props.accessibilityLabel)).toEqual(
      ['월', '화', '수', '목', '금', '토', '일'].map((d) => s.weekdayLabel(1, d)),
    );
    expect(chips.map((c) => (c.props.accessibilityState as { checked: boolean }).checked)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    for (const c of chips) expect(minHeightOf(c)).toBeGreaterThanOrEqual(touch.min);
    // 수요일을 켜고, 월요일을 끈다
    press(chips[2]);
    expect(onChange).toHaveBeenLastCalledWith({
      alarms: [{ weekdays: [1, 3], hour: '7', minute: '30' }],
      repeat: null,
    });
    press(chips[0]);
    expect(onChange).toHaveBeenLastCalledWith({ alarms: [{ weekdays: [], hour: '7', minute: '30' }], repeat: null });

    const inputs = findAll(el, (e) => e.type === AppTextInput);
    expect(inputs.map((i) => i.props.accessibilityLabel)).toEqual([s.hourLabel(1), s.minuteLabel(1)]);
    expect(inputs.map((i) => i.props.keyboardType)).toEqual(['number-pad', 'number-pad']);
    (inputs[0]!.props.onChangeText as (v: string) => void)('21');
    expect(onChange).toHaveBeenLastCalledWith({ alarms: [{ weekdays: [1], hour: '21', minute: '30' }], repeat: null });

    const remove = byLabel(el, s.removeLabel(1))[0]!;
    press(remove);
    expect(onChange).toHaveBeenLastCalledWith({ alarms: [], repeat: null });
  });

  it('CHL-R19: 다시 알림은 끔 / 10·20·30·60분 / 1~3번 중에서 고른다', () => {
    const off = tree(one);
    const radios = byRole(off.el, 'radio');
    expect(radios.map((r) => r.props.accessibilityLabel)).toEqual([
      s.repeatOffLabel,
      s.repeatIntervalLabel(10),
      s.repeatIntervalLabel(20),
      s.repeatIntervalLabel(30),
      s.repeatIntervalLabel(60),
    ]);
    expect((radios[0]!.props.accessibilityState as { checked: boolean }).checked).toBe(true);
    for (const r of radios) expect(minHeightOf(r)).toBeGreaterThanOrEqual(touch.min);
    // 간격을 고르면 횟수는 1번부터
    press(radios[2]);
    expect(off.onChange).toHaveBeenLastCalledWith({ ...one, repeat: { intervalMin: 20, count: 1 } });

    const on = tree({ ...one, repeat: { intervalMin: 20, count: 2 } });
    const onRadios = byRole(on.el, 'radio');
    expect(onRadios.map((r) => r.props.accessibilityLabel)).toEqual([
      s.repeatOffLabel,
      s.repeatIntervalLabel(10),
      s.repeatIntervalLabel(20),
      s.repeatIntervalLabel(30),
      s.repeatIntervalLabel(60),
      s.repeatCountLabel(1),
      s.repeatCountLabel(2),
      s.repeatCountLabel(3),
    ]);
    expect(onRadios.map((r) => (r.props.accessibilityState as { checked: boolean }).checked)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      true,
      false,
    ]);
    press(onRadios[7]);
    expect(on.onChange).toHaveBeenLastCalledWith({ ...one, repeat: { intervalMin: 20, count: 3 } });
    // 간격을 바꿔도 횟수는 그대로
    press(onRadios[4]);
    expect(on.onChange).toHaveBeenLastCalledWith({ ...one, repeat: { intervalMin: 60, count: 2 } });
    press(onRadios[0]);
    expect(on.onChange).toHaveBeenLastCalledWith({ ...one, repeat: null });
  });

  it('CHL-R19: 알림이 없으면 다시 알림 고르기를 보이지 않는다', () => {
    expect(byRole(tree({ alarms: [], repeat: null }).el, 'radio')).toHaveLength(0);
  });

  it('CHL-R19: disabled면 모든 버튼과 입력을 막는다', () => {
    const el = AlarmEditor({ value: one, onChange: jest.fn(), disabled: true }) as El;
    for (const c of [...byRole(el, 'checkbox'), ...byRole(el, 'radio')]) expect(c.props.disabled).toBe(true);
    for (const b of findAll(el, (e) => e.type === AppButton)) expect(b.props.disabled).toBe(true);
    for (const i of findAll(el, (e) => e.type === AppTextInput)) expect(i.props.editable).toBe(false);
  });
});

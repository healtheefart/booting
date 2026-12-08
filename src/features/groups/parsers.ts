import { z } from 'zod';

// 서버 응답은 zod로 좁혀서 쓴다(생성 타입이 아직 없다). 모양이 어긋나면 던진다.
// 1대1 방(kind = 'direct')은 이름이 null이다. 화면은 roomTitle(direct 기능)로 상대 이름을 보인다(GRP-R24).
const groupSchema = z.object({
  id: z.string(),
  kind: z.enum(['group', 'direct']),
  name: z.string().nullable(),
  created_at: z.string(),
});
export type Group = z.infer<typeof groupSchema>;

export const parseGroup = (row: unknown): Group => groupSchema.parse(row);
export const parseGroupList = (rows: unknown): Group[] => z.array(groupSchema).parse(rows);

const previewSchema = z.object({
  group_id: z.string(),
  name: z.string(),
  member_count: z.number(),
  expired: z.boolean(),
});
export type InvitePreview = z.infer<typeof previewSchema>;

/** preview_invite는 표를 돌려준다. 행이 없으면 없는 코드(null). */
export function parseInvitePreview(rows: unknown): InvitePreview | null {
  const list = z.array(previewSchema).parse(rows);
  return list[0] ?? null;
}

const memberRowSchema = z.object({
  user_id: z.string(),
  role: z.enum(['owner', 'member']),
  joined_at: z.string(),
  left_at: z.string().nullable(),
});
const profileRowSchema = z.object({
  id: z.string(),
  nickname: z.string().nullable(),
  avatar_url: z.string().nullable(),
});
export type MemberRow = z.infer<typeof memberRowSchema>;
export type ProfileRow = z.infer<typeof profileRowSchema>;

export const parseMemberRows = (rows: unknown): MemberRow[] => z.array(memberRowSchema).parse(rows);
export const parseProfileRows = (rows: unknown): ProfileRow[] => z.array(profileRowSchema).parse(rows);

export type Member = {
  user_id: string;
  role: 'owner' | 'member';
  nickname: string | null;
  avatar_url: string | null;
  left_at: string | null;
};

/** 멤버 행에 닉네임·아바타를 붙인다. 프로필을 볼 수 없는 사람(나간 멤버 등)은 null. */
export function joinMembers(members: MemberRow[], profiles: ProfileRow[]): Member[] {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  return members.map((m) => ({
    user_id: m.user_id,
    role: m.role,
    nickname: byId.get(m.user_id)?.nickname ?? null,
    avatar_url: byId.get(m.user_id)?.avatar_url ?? null,
    left_at: m.left_at,
  }));
}

const challengeSchema = z.object({
  id: z.string(),
  title: z.string(),
  icon: z.string().nullable(),
  type: z.enum(['proof', 'budget', 'accumulate']),
  start_date: z.string(),
  end_date: z.string(),
});
export type ChallengeItem = z.infer<typeof challengeSchema>;
export const parseChallengeList = (rows: unknown): ChallengeItem[] => z.array(challengeSchema).parse(rows);

const banSchema = z.object({
  user_id: z.string(),
  nickname: z.string(),
  avatar_url: z.string().nullable(),
  banned_at: z.string(),
});
export type Ban = z.infer<typeof banSchema>;

export const parseBanList = (rows: unknown): Ban[] => z.array(banSchema).parse(rows);

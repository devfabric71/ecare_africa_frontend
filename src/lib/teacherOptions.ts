/**
 * Teacher pickers for timetable/assignment screens.
 *
 * A user can hold several roles: e.g. a patron, matron, DOD or DOS who also
 * teaches. They count as a teacher when "teacher" is their primary role
 * (users.role) OR one of their additional roles (user_roles → roles[]).
 */

export type UserWithRoles = {
  id: string;
  name: string;
  email?: string | null;
  role?: string | null;
  status?: string | null;
  roles?: Array<{ slug?: string | null; name?: string | null }> | null;
};

export type TeacherOption = { id: string; name: string; label: string };

const ROLE_LABELS: Record<string, string> = {
  school_admin: "School Admin",
  director_of_discipline: "DOD",
  director_of_studies: "DOS",
  patron: "Patron",
  matron: "Matron",
  boarding_officer: "Boarding Officer",
  gate_keeper: "Gate Keeper",
  finance_officer: "Finance",
  staff: "Staff",
};

const userRoleSlugs = (user: UserWithRoles) => {
  const slugs = new Set<string>();
  if (user.role) slugs.add(user.role.toLowerCase());
  (user.roles ?? []).forEach((role) => {
    if (role?.slug) slugs.add(role.slug.toLowerCase());
  });
  return slugs;
};

export const isTeacherUser = (user: UserWithRoles) => userRoleSlugs(user).has("teacher");

/** "Jane Doe (Patron)" — shows the user's other roles so multi-role staff are easy to spot. */
const teacherLabel = (user: UserWithRoles) => {
  const others = [...userRoleSlugs(user)]
    .filter((slug) => slug !== "teacher")
    .map((slug) => ROLE_LABELS[slug] ?? slug.replace(/_/g, " "));
  return others.length ? `${user.name} (${others.join(", ")})` : user.name;
};

/**
 * Users who can be picked as a teacher, sorted by name. `keepIds` keeps users
 * already assigned (e.g. the current teacher of a slot being edited) even if
 * they no longer hold the teacher role, so editing never silently drops them.
 */
export const teacherOptions = (users: UserWithRoles[], keepIds: Array<string | null | undefined> = []): TeacherOption[] => {
  const keep = new Set(keepIds.filter(Boolean) as string[]);
  return users
    .filter((user) => keep.has(user.id) || (isTeacherUser(user) && user.status !== "inactive"))
    .map((user) => ({ id: user.id, name: user.name, label: teacherLabel(user) }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

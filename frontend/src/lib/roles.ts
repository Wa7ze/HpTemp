// Where a user lands right after signing in
export const landingPath = (perms: Set<string>) => perms.has('access.manage') ? '/dashboard' : '/tickets'

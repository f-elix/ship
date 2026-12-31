# TypeScript conventions — details

Read [typescript.md](typescript.md) first.

## Types over interfaces

Prefer types over interfaces.

## Avoid `any`

```typescript
// ❌ Bad: Using any
function processData(data: any): any {
	return data.map((user: any) => ({ ...user, processed: true }));
}

// ✅ Good: Be specific
function processData(data: User[]): ProcessedUser[] {
	return data.map((user) => ({ ...user, processed: true }));
}

// ✅ Good: If you truly don't know the type, decode the raw input where it enters
async function handleWebhook(request: Request) {
	const event = parseWebhookEvent(await request.json()); // the schema library's decoder, throws when invalid

	console.info(event.type);
}

// ⚠️ Acceptable: With an oxlint-disable comment and its reason
// oxlint-disable-next-line typescript/no-explicit-any -- compares arbitrary values structurally
export function deepEqual(obj1: any, obj2: any): boolean {
	// Implementation
}
```

## Utility types

Use TypeScript's built-in utilities:

```typescript
// Partial - makes all properties optional
type PartialUser = Partial<User>;

// Required - makes all properties required
type RequiredUser = Required<PartialUser>;

// Pick - select specific properties
type UserEmailOnly = Pick<User, 'email'>;
type UserNameAndEmail = Pick<User, 'name' | 'email'>;

// Omit - exclude specific properties
type UserWithoutEmail = Omit<User, 'email'>;

// Record - create an object type with specific keys and value type
type UserRoles = Record<string, 'admin' | 'editor' | 'viewer'>;

// ReturnType - extract return type of a function
type UserResult = ReturnType<typeof fetchUser>;

// Parameters - extract parameters of a function
type FetchUserParams = Parameters<typeof fetchUser>;

// Awaited - unwrap Promise types
type ResolvedUser = Awaited<Promise<User>>;
```

## Return types

Prefer inference over explicit return types.

```typescript
// The return type is inferred as `number`, no need to specify it
export function average(values: number[]) {
	const total = values.reduce((sum, value) => sum + value, 0);

	return values.length === 0 ? 0 : total / values.length;
}

// The return type is inferred as `string`, no need to specify it
function initials(firstName: string, lastName: string) {
	return firstName[0] + lastName[0];
}

// You might specify an explicit return type for complex returns
export function processOrder(order: Order): {
	isValid: boolean;
	errors: string[];
	processedOrder?: ProcessedOrder;
} {
	// Implementation
}

// ⚠️ Better: Extract to named type for reusability
export type OrderProcessResult = {
	isValid: boolean;
	errors: string[];
	processedOrder?: ProcessedOrder;
};

export function processOrder(order: Order): OrderProcessResult {
	// Implementation
}
```

## Enums vs union types

Avoid enums, use const objects and union types.

```typescript
// ✅ Preferred: Use const objects with union types (tree-shakeable)
export const OrderStatus = {
	PENDING: 'pending',
	PAID: 'paid',
	SHIPPED: 'shipped',
	DELIVERED: 'delivered'
} as const;

export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

// Usage:
const status: OrderStatus = OrderStatus.PENDING;

// ✅ Also good: Simple union types for few values
export type UserRole = 'admin' | 'editor' | 'viewer';
```

## Function signatures

```typescript
// ✅ Good: Clear parameter types
function formatUserName(
	firstName: string,
	lastName: string,
	options?: { uppercase?: boolean; middleName?: string }
) {
	// Implementation
}

// ✅ Good: Use object for many parameters
type FormatUserNameOptions = {
	firstName: string;
	lastName: string;
	middleName?: string;
	uppercase?: boolean;
	includeTitle?: boolean;
};

function formatUserName(options: FormatUserNameOptions): string {
	// Implementation
}

// ❌ Bad: Too many parameters
function formatUserName(
	firstName: string,
	lastName: string,
	middleName?: string,
	uppercase?: boolean,
	includeTitle?: boolean
) {
	// Hard to remember parameter order
}

// ❌️ Bad: Avoid boolean parameters
function formatUserName(user: User, uppercase?: boolean, includeTitle?: boolean) {
	//
}

// We can't know what the boolean parameters do just by looking at the function call
formatUserName(user, false, true);
```

## Type assertions

```typescript
// ❌ Bad: Type assertion without validation
const response = await fetch('/api/user');
const user = (await response.json()) as User; // Unsafe!

// ✅ Good: Validate instead of asserting
const response = await fetch('/api/user');
const user = User.parse(await response.json()); // Throws if invalid

// ⚠️ Acceptable: When you know more than TypeScript, say why in a SAFETY comment
// SAFETY: the template renders exactly one `.my-element` div
const element = document.querySelector('.my-element') as HTMLDivElement;
// But better to check:
const element = document.querySelector<HTMLDivElement>('.my-element');
if (!element) {
	return;
}
// Safe to use as HTMLDivElement

// ❌️ Bad: Avoid non-null assertion
const user = users.find((u) => u.id === targetId)!;
// ✅ Good: handle null case
const user = users.find((u) => u.id === targetId);
if (!user) throw new Error('User not found');
```

## Avoid nested `if`s

Don't put an `if` inside another `if`. The reader has to hold every outer condition to know when the inner line runs. Nesting is also a clue that the logic itself needs work, so look for a simpler shape before you flatten it:

- Several branches give the same result: merge their conditions into one, with a name.
- The branches pick a value from a kind or status: use a lookup object or a `switch`.
- The outer condition rules out a case: handle it first and return early.
- The inner decision stands on its own: move it into a function named for what it decides.

Don't flatten by joining unrelated conditions into one long `&&`, or by nesting ternaries: the logic is just as hard to follow.

```typescript
// ❌ Bad: three levels to find out who pays for shipping
function shippingCost(order: Order) {
	if (order.items.length > 0) {
		if (!order.isMember) {
			if (order.total < 50) {
				return 8;
			}
		}
	}

	return 0;
}

// ✅ Good: the branches were one rule
function shippingCost(order: Order) {
	const shipsFree = order.items.length === 0 || order.isMember || order.total >= 50;

	return shipsFree ? 0 : 8;
}
```

## Inline trivial single-use functions

A small function with one caller has to earn its name. Inline it when the reader learns nothing from the name and has to jump to the definition to follow the caller. The usual signs:

- The body is as short and clear as the call: `hasIssue(issues, 'past_due')` for `issues.some(({ kind }) => kind === 'past_due')`.
- The caller works around the result: it overrides a field the function just set, or unwraps what the function just wrapped.
- The arguments are variables of the same names, already in scope at the call.
- The code around the call does the same kind of thing inline.

Having one caller is not enough. Keep the function when:

- Its name or comment says something the code doesn't, such as a business rule, a vendor quirk or what a regex is for.
- It keeps a long function or a component's markup readable, or inlining it would nest conditions.
- Tests call it directly.
- TypeScript needs it, such as a type guard.

```typescript
// ❌ Bad: the caller overrides half of what the function returns
const periodOf = (item: Item) => ({ start: toDate(item.start), end: toDate(item.end) });

const period = { ...periodOf(item), ...(movedTo !== null && { end: toDate(movedTo) }) };

// ✅ Good: each field is set once
const period = { start: toDate(item.start), end: toDate(movedTo ?? item.end) };

// ✅ Good: one caller, but the name and comment explain the check
/** iPadOS Safari says it is a Mac, so a Mac with a touch screen is an iPad. */
const isIPad = () => navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1;
```

## Narrow scope

Make every variable visible to as few lines as possible. Declare it right before its first use, with its final value. Build that value in one expression when you can: a reader shouldn't have to track a variable across lines that don't touch it.

The usual miss is an empty array, object, `Set` or `Map` that a later loop fills. Build it with `map`, `filter`, `flatMap` or `reduce`, or move the loop into a function that returns it. The same goes for a collection a nested callback fills on the side: derive it from the data it comes from.

```typescript
// ❌ Bad: `orders` and `rejected` are declared far from the code that gives them their values
const rejected = new Set<string>();
// …
const orders: Order[] = [];

for (const row of rows) {
	const order = parseOrder(row);

	if (order) orders.push(order);
	else rejected.add(row);
}

// ✅ Good: each value comes from one expression, where it's used
const orders = rows.map(parseOrder).filter((order) => order !== undefined);
const rejected = new Set(rows.filter((row) => parseOrder(row) === undefined));
```

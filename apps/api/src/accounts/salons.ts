import { type Db, type Salon, salons, users } from "@ritchie/db";
import {
	type CreateSalonInput,
	endOfDayInPlatformZone,
	type SalonDto,
	type SalonStatus,
	toPlatformDate,
	type UpdateSalonInput,
} from "@ritchie/shared";
import { asc, eq } from "drizzle-orm";
import { deleteOtherSessions, isSalonActive } from "../auth/session.ts";
import { hashPassword } from "./password.ts";

export function salonStatus(salon: Salon, now: Date): SalonStatus {
	if (salon.suspended) return "suspended";
	return isSalonActive(salon, now) ? "active" : "expired";
}

export function toSalonDto(
	salon: Salon,
	ownerUsername: string,
	now: Date,
): SalonDto {
	return {
		id: salon.id,
		name: salon.name,
		ownerUsername,
		status: salonStatus(salon, now),
		subscriptionEndsOn: toPlatformDate(salon.subscriptionEndsAt),
		features: {
			booking: salon.featureBooking,
			reminders: salon.featureReminders,
			knowledgeFiles: salon.featureKnowledgeFiles,
		},
		limits: {
			monthlyMessages: salon.monthlyMessageLimit,
			monthlyConversations: salon.monthlyConversationLimit,
		},
		sendLimits: {
			minDelaySeconds: Math.round(salon.waMinDelayMs / 1000),
			maxDelaySeconds: Math.round(salon.waMaxDelayMs / 1000),
			maxPerMinute: salon.waMaxPerMinute,
		},
		createdAt: salon.createdAt.toISOString(),
	};
}

const salonWithOwner = (db: Db) =>
	db
		.select({ salon: salons, ownerUsername: users.username })
		.from(salons)
		.innerJoin(users, eq(users.salonId, salons.id));

export async function listSalons(db: Db, now: Date): Promise<SalonDto[]> {
	const rows = await salonWithOwner(db).orderBy(asc(salons.name));
	return rows.map((r) => toSalonDto(r.salon, r.ownerUsername, now));
}

export async function getSalon(
	db: Db,
	id: string,
	now: Date,
): Promise<SalonDto | null> {
	const [row] = await salonWithOwner(db).where(eq(salons.id, id)).limit(1);
	return row ? toSalonDto(row.salon, row.ownerUsername, now) : null;
}

export type CreateSalonResult =
	{ ok: true; salon: SalonDto } | { ok: false; reason: "username_taken" };

/** Creates the salon and its owner account together (FR-5). */
export async function createSalon(
	db: Db,
	input: CreateSalonInput,
	now: Date,
): Promise<CreateSalonResult> {
	const passwordHash = await hashPassword(input.password);
	return db.transaction(async (tx) => {
		const [taken] = await tx
			.select({ id: users.id })
			.from(users)
			.where(eq(users.username, input.username))
			.limit(1);
		if (taken) return { ok: false, reason: "username_taken" } as const;

		const [salon] = await tx
			.insert(salons)
			.values({
				name: input.name,
				subscriptionEndsAt: endOfDayInPlatformZone(input.subscriptionEndsOn),
				featureBooking: input.features.booking,
				featureReminders: input.features.reminders,
				featureKnowledgeFiles: input.features.knowledgeFiles,
				monthlyMessageLimit: input.limits.monthlyMessages,
				monthlyConversationLimit: input.limits.monthlyConversations,
			})
			.returning();
		if (!salon) throw new Error("salon insert returned nothing");
		await tx.insert(users).values({
			username: input.username,
			passwordHash,
			role: "salon",
			salonId: salon.id,
		});
		return { ok: true, salon: toSalonDto(salon, input.username, now) } as const;
	});
}

/** Applies only the fields present in `input` (FR-5, FR-8). */
export async function updateSalon(
	db: Db,
	id: string,
	input: UpdateSalonInput,
	now: Date,
): Promise<SalonDto | null> {
	const set: Partial<typeof salons.$inferInsert> = {};
	if (input.name !== undefined) set.name = input.name;
	if (input.suspended !== undefined) set.suspended = input.suspended;
	if (input.subscriptionEndsOn !== undefined) {
		set.subscriptionEndsAt = endOfDayInPlatformZone(input.subscriptionEndsOn);
	}
	const { features, limits } = input;
	if (features?.booking !== undefined) set.featureBooking = features.booking;
	if (features?.reminders !== undefined)
		set.featureReminders = features.reminders;
	if (features?.knowledgeFiles !== undefined) {
		set.featureKnowledgeFiles = features.knowledgeFiles;
	}
	if (limits?.monthlyMessages !== undefined) {
		set.monthlyMessageLimit = limits.monthlyMessages;
	}
	if (limits?.monthlyConversations !== undefined) {
		set.monthlyConversationLimit = limits.monthlyConversations;
	}
	if (input.sendLimits) {
		set.waMinDelayMs = input.sendLimits.minDelaySeconds * 1000;
		set.waMaxDelayMs = input.sendLimits.maxDelaySeconds * 1000;
		set.waMaxPerMinute = input.sendLimits.maxPerMinute;
	}

	if (Object.keys(set).length > 0) {
		await db.update(salons).set(set).where(eq(salons.id, id));
	}
	return getSalon(db, id, now);
}

/** Sets a new password for the salon's owner and logs them out everywhere (FR-10). */
export async function resetSalonPassword(
	db: Db,
	salonId: string,
	newPassword: string,
): Promise<boolean> {
	const [user] = await db
		.update(users)
		.set({ passwordHash: await hashPassword(newPassword) })
		.where(eq(users.salonId, salonId))
		.returning({ id: users.id });
	if (!user) return false;
	await deleteOtherSessions(db, user.id);
	return true;
}

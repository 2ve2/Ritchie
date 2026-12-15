import { apiErrorSchema } from "@ritchie/shared";

/** Arabic text for API error codes the dashboards show to people. */
const messages: Record<string, string> = {
	invalid_credentials: "اسم المستخدم أو كلمة المرور غير صحيحة.",
	locked: "محاولات كثيرة. حاول بعد ١٥ دقيقة.",
	account_inactive: "الحساب غير نشط. تواصل مع إدارة المنصة.",
	unauthenticated: "سجّل دخولك أولاً.",
	forbidden: "ليس لديك صلاحية.",
	username_taken: "اسم المستخدم مستخدم من قبل.",
	wrong_password: "كلمة المرور الحالية غير صحيحة.",
	invalid_body: "تحقق من البيانات المدخلة.",
	not_found: "غير موجود.",
};

/** Reads an error response into a code and an Arabic message. */
export async function readError(
	res: Response,
): Promise<{ code: string; message: string }> {
	const parsed = apiErrorSchema.safeParse(await res.json().catch(() => null));
	const code = parsed.success ? parsed.data.error.code : "unknown";
	return { code, message: messages[code] ?? "حدث خطأ. حاول مرة أخرى." };
}

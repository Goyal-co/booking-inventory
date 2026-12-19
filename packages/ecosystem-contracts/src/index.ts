import { z } from "zod";

export const blockCustomerSchema = z.object({
  unitId: z.string().cuid(),
  customerName: z.string().min(2).max(100),
  customerEmail: z.string().email(),
  customerPhone: z.string().min(10).max(15),
  saleablePricePerSqft: z.number().positive().optional(),
  leadId: z.string().optional(),
});

export const costSheetCalculateSchema = z.object({
  unitId: z.string().cuid(),
  saleablePricePerSqft: z.number().positive(),
});

export const digitalFormStepSchema = z.object({
  step: z.enum([
    "cover",
    "apartment",
    "project",
    "applicant",
    "jointApplicant",
    "geographic",
    "occupation",
    "communication",
    "sourceOfFund",
    "authority",
    "sourceOfEnquiry",
    "realEstateAgents",
    "earnestDeposit",
    "terms",
    "documents",
    "consent",
  ]),
  data: z.record(z.unknown()),
});

export const walkInLeadSchema = z.object({
  customerName: z.string().min(2, "Enter the visitor's full name (at least 2 characters)."),
  customerPhone: z
    .string()
    .trim()
    .min(1, "Enter the visitor's mobile number.")
    .max(20, "Enter a valid mobile number. India: 10 digits. Other countries: include country code, for example +14155552671.")
    .refine((value) => {
      const digits = value.replace(/\D/g, "");
      return digits.length >= 8 && digits.length <= 15;
    }, "Enter a valid mobile number. India: 10 digits. Other countries: include country code, for example +14155552671."),
  customerEmail: z
    .string()
    .email("Enter a valid email address, or leave email blank.")
    .optional()
    .or(z.literal("")),
  projectId: z.string().cuid().optional().or(z.literal("")),
  projectName: z.string().min(1).max(200).optional().or(z.literal("")),
});
// Project is preferred but server auto-picks the sole published project when omitted.

export const leadAssignSchema = z
  .object({
    salesUserId: z.string().cuid("Select a salesperson from the list."),
    notes: z.string().optional(),
    /** Channel partner the visitor is with today (when multiple CPs registered the same phone). */
    visitingPartnerCpId: z.string().min(1).max(120).optional(),
    visitingPartnerName: z.string().min(1).max(200).optional(),
    /** EOI association id for the selected CP (scopes Partner Portal notify). */
    eoiCpLeadId: z.string().min(1).max(120).optional(),
    projectId: z.string().min(1).max(120).optional(),
    projectName: z.string().min(1).max(200).optional(),
    /** Customer email OTP confirming site visit (required unless skipOtp). */
    otp: z.string().optional(),
    /** Reception / sales may bypass email OTP when customer cannot receive mail. */
    skipOtp: z.boolean().optional(),
  })
  .refine((d) => d.skipOtp === true || /^\d{6}$/.test((d.otp ?? "").trim()), {
    message: "Enter the 6-digit OTP or choose Proceed without OTP",
    path: ["otp"],
  })
  .refine((d) => Boolean(d.projectId?.trim() || d.projectName?.trim()), {
    message: "Select Current project before checking in. The site visit is recorded against the site being visited.",
    path: ["projectId"],
  });

export const integrationEventSchema = z.object({
  type: z.enum([
    "lead.created",
    "lead.site_visit",
    "unit.blocked",
    "booking.submitted",
    "booking.confirmed",
    "payment.due",
    "payment.received",
  ]),
  entityId: z.string(),
  payload: z.record(z.unknown()),
  timestamp: z.string().datetime().optional(),
});

export const titanBookingPayloadSchema = z.object({
  leadId: z.string(),
  fatherSpouseName: z.string().optional(),
  dateOfBirth: z.string().optional(),
  maritalStatus: z.string().optional(),
  nationality: z.string().optional(),
  communicationAddress: z.string().optional(),
  permanentAddress: z.string().optional(),
  occupation: z.string().optional(),
  organizationName: z.string().optional(),
  designation: z.string().optional(),
  sourceOfFund: z.string().optional(),
  sourceOfEnquiry: z.string().optional(),
});

export type BlockCustomerInput = z.infer<typeof blockCustomerSchema>;
export type CostSheetCalculateInput = z.infer<typeof costSheetCalculateSchema>;
export type IntegrationEvent = z.infer<typeof integrationEventSchema>;
export type TitanBookingPayload = z.infer<typeof titanBookingPayloadSchema>;

function stepData(formData: Record<string, unknown>, step: string): Record<string, unknown> {
  const raw = formData[step];
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

/** Maps nested digital form steps to flat Titan CRM payload fields (Rudra Step 4). */
export function mapDigitalFormToTitanPayload(formData: Record<string, unknown>) {
  const applicant = stepData(formData, "applicant");
  const occupation = stepData(formData, "occupation");
  const communication = stepData(formData, "communication");
  const geographic = stepData(formData, "geographic");
  const sourceOfFund = stepData(formData, "sourceOfFund");
  const sourceOfEnquiry = stepData(formData, "sourceOfEnquiry");

  const str = (...vals: unknown[]) => {
    for (const v of vals) {
      if (typeof v === "string" && v.trim()) return v.trim();
      if (Array.isArray(v) && v.length) {
        const joined = v.map(String).filter(Boolean).join(", ");
        if (joined) return joined;
      }
    }
    return undefined;
  };

  return titanBookingPayloadSchema.partial().parse({
    fatherSpouseName: str(applicant.fatherSpouseName, formData.fatherSpouseName),
    dateOfBirth: str(applicant.dateOfBirth, formData.dateOfBirth),
    maritalStatus: str(applicant.maritalStatus, formData.maritalStatus),
    nationality: str(applicant.nationality, formData.nationality),
    // Customer form uses geographic.*; keep communication.* as legacy fallback
    communicationAddress: str(
      geographic.communicationAddress,
      communication.address,
      communication.communicationAddress,
      formData.communicationAddress
    ),
    permanentAddress: str(
      geographic.permanentAddress,
      communication.permanentAddress,
      formData.permanentAddress
    ),
    // Customer form: occupationType; legacy: occupation
    occupation: str(
      occupation.occupationType,
      occupation.occupation,
      formData.occupation
    ),
    organizationName: str(occupation.organizationName, formData.organizationName),
    designation: str(occupation.designation, formData.designation),
    // Customer form: fundingType; legacy: source
    sourceOfFund: str(
      sourceOfFund.fundingType,
      sourceOfFund.source,
      typeof formData.sourceOfFund === "string" ? formData.sourceOfFund : undefined
    ),
    // Customer form: sources[]; legacy: source
    sourceOfEnquiry: str(
      sourceOfEnquiry.sources,
      sourceOfEnquiry.source,
      sourceOfEnquiry.sourceDetails,
      typeof formData.sourceOfEnquiry === "string" ? formData.sourceOfEnquiry : undefined
    ),
  });
}

export const attachCustomerToBlockSchema = blockCustomerSchema.omit({ unitId: true });

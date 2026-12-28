import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { distanceMeters, locationProblem, nextEvent } from "./attendance";
const fixedPinId = "11111111-1111-4111-8111-111111111111";
export const getAttendance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [pin, records, role] = await Promise.all([
      context.supabase
        .from("office_geofences")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      context.supabase
        .from("attendance_records")
        .select("id,event_type,created_at,distance_meters,photo_path")
        .eq("student_id", context.userId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(20),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    ]);
    if (pin.error || records.error || role.error)
      throw new Error("Could not load attendance. Please try again.");
    const isAdmin = role.data === true;
    let correctionRequestsQuery = context.supabase
      .from("attendance_correction_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);
    if (!isAdmin) {
      correctionRequestsQuery = correctionRequestsQuery.eq("requester_id", context.userId);
    }
    const correctionRequests = await correctionRequestsQuery;
    if (correctionRequests.error)
      throw new Error("Could not load correction requests. Please try again.");

    const recordIds = [
      ...new Set(
        [
          ...(correctionRequests.data ?? []).map((request) => request.attendance_record_id),
          ...(records.data ?? []).map((record) => record.id),
        ].filter(Boolean),
      ),
    ];
    let requestRecords: Array<{
      id: string;
      event_type: string;
      created_at: string;
    }> = [];
    if (recordIds.length > 0) {
      const related = await context.supabase
        .from("attendance_records")
        .select("id,event_type,created_at")
        .in("id", recordIds);
      if (related.error)
        throw new Error("Could not load correction request details. Please try again.");
      requestRecords = related.data ?? [];
    }

    return {
      pin: pin.data,
      records: records.data ?? [],
      isAdmin,
      correctionRequests: correctionRequests.data ?? [],
      requestRecords,
    };
  });
export const savePin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      name: z.string().trim().min(1).max(100),
    }),
  )
  .handler(async ({ context, data }) => {
    const role = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (role.error || !role.data)
      throw new Error("Only designated admins can change the location pin.");
    const { error } = await context.supabase
      .from("office_geofences")
      .upsert({ id: fixedPinId, ...data, radius_meters: 50, is_active: true });
    if (error) throw new Error("The office pin could not be saved.");
    return { saved: true };
  });
export const submitAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: FormData) => {
    if (!(input instanceof FormData)) throw new Error("Please attach a photo.");
    const photo = input.get("photo");
    if (
      !(photo instanceof File) ||
      photo.size === 0 ||
      photo.size > 8 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(photo.type)
    )
      throw new Error("Choose a JPG, PNG or WebP photo under 8 MB.");
    const location = z
      .object({
        latitude: z.coerce.number().min(-90).max(90),
        longitude: z.coerce.number().min(-180).max(180),
        accuracy: z.coerce.number().min(0).max(50),
        timestamp: z.coerce.number(),
        event: z.enum(["check_in", "check_out"]),
      })
      .parse(Object.fromEntries(input.entries()));
    return { photo, ...location };
  })
  .handler(async ({ context, data }) => {
    const { data: pin, error: pinError } = await context.supabase
      .from("office_geofences")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (pinError || !pin) throw new Error("An admin must set the office pin first.");
    const problem = locationProblem(data, pin, Date.now());
    if (problem) throw new Error(problem);
    const { data: last, error: lastError } = await context.supabase
      .from("attendance_records")
      .select("event_type")
      .eq("student_id", context.userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastError) throw new Error("Could not verify your attendance state.");
    if (data.event !== nextEvent(last?.event_type ?? null))
      throw new Error("Attendance changed. Refresh and try again.");
    const bytes = new Uint8Array(await data.photo.arrayBuffer());
    const valid =
      (data.photo.type === "image/jpeg" &&
        bytes[0] === 255 &&
        bytes[1] === 216 &&
        bytes[2] === 255) ||
      (data.photo.type === "image/png" &&
        bytes[0] === 137 &&
        bytes[1] === 80 &&
        bytes[2] === 78 &&
        bytes[3] === 71) ||
      (data.photo.type === "image/webp" &&
        new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
        new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP");
    if (!valid) throw new Error("This file is not a supported photo.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const extension =
      data.photo.type === "image/jpeg" ? "jpg" : data.photo.type === "image/png" ? "png" : "webp";
    const path = `${context.userId}/${crypto.randomUUID()}.${extension}`;
    const upload = await supabaseAdmin.storage
      .from("attendance-photos")
      .upload(path, bytes, { contentType: data.photo.type, upsert: false });
    if (upload.error) throw new Error("Photo upload failed. Your attendance was not saved.");
    const record = await supabaseAdmin.from("attendance_records").insert({
      student_id: context.userId,
      office_geofence_id: pin.id,
      event_type: data.event,
      latitude: data.latitude,
      longitude: data.longitude,
      accuracy_meters: data.accuracy,
      distance_meters: distanceMeters(data, pin),
      photo_path: path,
    });
    if (record.error) {
      await supabaseAdmin.storage.from("attendance-photos").remove([path]);
      throw new Error("Attendance could not be saved. Refresh your location and try again.");
    }
    return { saved: true };
  });

export const submitCorrectionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      attendanceRecordId: z.string().uuid(),
      proposedAt: z.string().min(1).max(40),
      reason: z.string().trim().min(1).max(2000),
    }),
  )
  .handler(async ({ context, data }) => {
    const proposedAt = new Date(data.proposedAt);
    if (!Number.isFinite(proposedAt.getTime())) {
      throw new Error("Choose a valid proposed date and time.");
    }

    const [record, existing] = await Promise.all([
      context.supabase
        .from("attendance_records")
        .select("id")
        .eq("id", data.attendanceRecordId)
        .eq("student_id", context.userId)
        .maybeSingle(),
      context.supabase
        .from("attendance_correction_requests")
        .select("id")
        .eq("attendance_record_id", data.attendanceRecordId)
        .eq("requester_id", context.userId)
        .eq("status", "pending")
        .limit(1)
        .maybeSingle(),
    ]);
    if (record.error || existing.error) {
      throw new Error("Could not verify the correction request.");
    }
    if (!record.data) {
      throw new Error("This attendance record does not belong to you.");
    }
    if (existing.data) {
      throw new Error("A pending correction request already exists for this record.");
    }

    const { error } = await context.supabase.from("attendance_correction_requests").insert({
      attendance_record_id: data.attendanceRecordId,
      requester_id: context.userId,
      proposed_at: proposedAt.toISOString(),
      reason: data.reason,
      status: "pending",
    });
    if (error) throw new Error("The correction request could not be submitted.");
    return { submitted: true };
  });

export const reviewCorrectionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      requestId: z.string().uuid(),
      status: z.enum(["approved", "rejected"]),
      reviewerNote: z.string().trim().max(2000),
    }),
  )
  .handler(async ({ context, data }) => {
    const role = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (role.error || !role.data) {
      throw new Error("Only designated admins can review correction requests.");
    }

    const { data: request, error: requestError } = await context.supabase
      .from("attendance_correction_requests")
      .select("id,attendance_record_id,proposed_at,status")
      .eq("id", data.requestId)
      .eq("status", "pending")
      .maybeSingle();
    if (requestError || !request) {
      throw new Error("This correction request is no longer pending.");
    }

    const reviewedAt = new Date().toISOString();
    const { data: reviewed, error: reviewError } = await context.supabase
      .from("attendance_correction_requests")
      .update({
        status: data.status,
        reviewed_by: context.userId,
        reviewer_note: data.reviewerNote || null,
        reviewed_at: reviewedAt,
      })
      .eq("id", data.requestId)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (reviewError || !reviewed) {
      throw new Error("The correction request could not be reviewed.");
    }

    if (data.status === "approved") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("attendance_records")
        .update({ created_at: request.proposed_at })
        .eq("id", request.attendance_record_id);
      if (error)
        throw new Error("The request was reviewed but the attendance time could not be corrected.");
    }

    return { reviewed: true };
  });

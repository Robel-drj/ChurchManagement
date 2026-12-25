import {
  archiveChurch,
  createChurch,
  getChurchById,
  listChurches,
  restoreChurch,
  updateChurch,
  updateChurchStatus,
} from "./churches.service.js";
import { actor, badRequest } from "../shared/controller-helpers.js";
import {
  ATTENTION_FILTERS,
  isUuid,
  paginationMeta,
  parsePagination,
} from "../shared/platform-utils.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function registerChurch(req, res, next) {
  try {
    const {
      churchName,
      address,
      phone,
      email,
      logoUrl,
    } = req.body;

    if (
      typeof churchName !== "string" ||
      churchName.trim().length < 2 ||
      churchName.trim().length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "Church name must contain between 2 and 150 characters.",
      });
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: "A valid email address is required.",
      });
    }

  const result = await createChurch(
  {
    churchName: churchName.trim(),
    address,
    phone,
    email: email?.trim().toLowerCase(),
    logoUrl,
  },
  req.user.id,
  req.ip
);

    return res.status(201).json({
      success: true,
      message: "Church registered successfully. It is currently pending activation.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getChurches(req, res, next) {
  try {
    const { status, search, attention } = req.query;

    const allowedStatuses = ["pending", "active", "suspended", "archived"];

    if (status && !allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid church status filter.",
      });
    }

    if (attention && !ATTENTION_FILTERS.includes(attention)) {
      return res.status(400).json({
        success: false,
        message: "Invalid attention filter.",
      });
    }

    const { limit, offset } = parsePagination(req.query);

    const result = await listChurches({
      status,
      search,
      attention,
      limit,
      offset,
    });

    return res.json({
      success: true,
      data: result.churches,
      migrationRequired: result.migrationRequired,
      pagination: paginationMeta({
        limit,
        offset,
        total: result.total,
        returned: result.churches.length,
      }),
    });
  } catch (error) {
    next(error);
  }
}

export async function getChurch(req, res, next) {
  try {
    const { churchId } = req.params;

    if (!UUID_REGEX.test(churchId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid church ID.",
      });
    }

    const church = await getChurchById(churchId);

    if (!church) {
      return res.status(404).json({
        success: false,
        message: "Church not found.",
      });
    }

    return res.json({
      success: true,
      data: church,
    });
  } catch (error) {
    next(error);
  }
}

export async function editChurch(req, res, next) {
  try {
    const { churchId } = req.params;

    if (!UUID_REGEX.test(churchId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid church ID.",
      });
    }

    const allowedFields = [
      "churchName",
      "address",
      "phone",
      "email",
      "logoUrl",
    ];

    const hasAllowedField = allowedFields.some(
      (field) => Object.hasOwn(req.body, field)
    );

    if (!hasAllowedField) {
      return res.status(400).json({
        success: false,
        message: "Provide at least one church field to update.",
      });
    }

    if (
      req.body.churchName !== undefined &&
      (
        typeof req.body.churchName !== "string" ||
        req.body.churchName.trim().length < 2 ||
        req.body.churchName.trim().length > 150
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Church name must contain between 2 and 150 characters.",
      });
    }

    if (
      req.body.email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email)
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid email address is required.",
      });
    }

    const data = { ...req.body };

    if (data.churchName) data.churchName = data.churchName.trim();
    if (data.email) data.email = data.email.trim().toLowerCase();

    const church = await updateChurch(
  churchId,
  data,
  req.user.id,
  req.ip
);
    if (!church) {
      return res.status(404).json({
        success: false,
        message: "Church not found.",
      });
    }

    return res.json({
      success: true,
      message: "Church information updated successfully.",
      data: church,
    });
  } catch (error) {
    next(error);
  }
}

export async function changeChurchStatus(req, res, next) {
  try {
    const { churchId } = req.params;
    const { status } = req.body;

    if (!UUID_REGEX.test(churchId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid church ID.",
      });
    }

  if (!["active", "suspended"].includes(status)) {
  return res.status(400).json({
    success: false,
    message: "Status must be either active or suspended.",
  });
}
const church = await updateChurchStatus(
  churchId,
  status,
  req.user.id,
  req.ip
);

    if (!church) {
      return res.status(404).json({
        success: false,
        message: "Church not found.",
      });
    }

    return res.json({
      success: true,
      message: `Church ${status === "active" ? "activated" : "suspended"} successfully.`,
      data: church,
    });
  } catch (error) {
    next(error);
  }
}

export async function archiveChurchHandler(req, res, next) {
  try {
    const { churchId } = req.params;
    if (!isUuid(churchId)) return badRequest(res, "Invalid church ID.");
    const church = await archiveChurch(churchId, {
      reason: req.body?.reason,
      ...actor(req),
    });
    return res.json({
      success: true,
      message: "Church archived successfully.",
      data: church,
    });
  } catch (error) {
    next(error);
  }
}

export async function restoreChurchHandler(req, res, next) {
  try {
    const { churchId } = req.params;
    if (!isUuid(churchId)) return badRequest(res, "Invalid church ID.");
    const church = await restoreChurch(churchId, actor(req));
    return res.json({
      success: true,
      message: "Church restored successfully.",
      data: church,
    });
  } catch (error) {
    next(error);
  }
}


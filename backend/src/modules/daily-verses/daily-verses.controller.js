import {
  getTodayDailyVerse,
  listDailyVerses,
  createDailyVerse,
  updateDailyVerse,
  deleteDailyVerse,
} from "./daily-verses.service.js";

import {
  dailyVerseSchema,
  dailyVerseIdSchema,
  listDailyVersesQuerySchema,
} from "./daily-verses.validation.js";

function sendValidationError(res, validation) {
  return res.status(400).json({
    success: false,
    message: "Validation failed.",
    errors: validation.error.flatten(),
  });
}

export async function getTodayVerse(req, res, next) {
  try {
    const verse = await getTodayDailyVerse(req.church.id);

    return res.status(200).json({
      success: true,
      data: verse,
    });
  } catch (error) {
    next(error);
  }
}

export async function getDailyVerses(req, res, next) {
  try {
    const validation = listDailyVersesQuerySchema.safeParse(req.query);

    if (!validation.success) {
      return sendValidationError(res, validation);
    }

    const verses = await listDailyVerses(req.church.id, validation.data);

    return res.status(200).json({
      success: true,
      data: verses,
    });
  } catch (error) {
    next(error);
  }
}

export async function addDailyVerse(req, res, next) {
  try {
    const validation = dailyVerseSchema.safeParse(req.body);

    if (!validation.success) {
      return sendValidationError(res, validation);
    }

    const verse = await createDailyVerse(
      req.church.id,
      req.user.id,
      validation.data
    );

    return res.status(201).json({
      success: true,
      message: "Daily verse created successfully.",
      data: verse,
    });
  } catch (error) {
    next(error);
  }
}

export async function editDailyVerse(req, res, next) {
  try {
    const idValidation = dailyVerseIdSchema.safeParse(req.params.id);

    if (!idValidation.success) {
      return res.status(400).json({
        success: false,
        message: "A valid daily verse ID is required.",
      });
    }

    const validation = dailyVerseSchema.safeParse(req.body);

    if (!validation.success) {
      return sendValidationError(res, validation);
    }

    const verse = await updateDailyVerse(
      req.church.id,
      idValidation.data,
      validation.data
    );

    return res.status(200).json({
      success: true,
      message: "Daily verse updated successfully.",
      data: verse,
    });
  } catch (error) {
    next(error);
  }
}

export async function removeDailyVerse(req, res, next) {
  try {
    const idValidation = dailyVerseIdSchema.safeParse(req.params.id);

    if (!idValidation.success) {
      return res.status(400).json({
        success: false,
        message: "A valid daily verse ID is required.",
      });
    }

    const result = await deleteDailyVerse(
      req.church.id,
      idValidation.data
    );

    return res.status(200).json({
      success: true,
      message: "Daily verse deleted successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

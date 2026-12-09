import Joi from 'joi';

export const registerSchema = Joi.object({
  name: Joi.string().min(2).max(80).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(6).max(100).required(),
  role: Joi.string().valid('job_seeker', 'recruiter').optional()
});

export const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required()
});

export const updateProfileSchema = Joi.object({
  name: Joi.string().min(2).max(80).optional(),
  profilePhoto: Joi.string().max(700000).allow('', null).optional(),
  preferences: Joi.object({
    theme: Joi.string().valid('light', 'dark', 'system').optional(),
    retainResumeText: Joi.boolean().optional()
  }).optional()
});

export const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().required(),
  newPassword: Joi.string().min(6).max(100).required()
});

export const jobMatchSchema = Joi.object({
  resumeId: Joi.string().required(),
  jobTitle: Joi.string().max(140).allow('', null).optional(),
  jobDescription: Joi.string().trim().min(10).max(20000).required()
});

export const candidateSearchSchema = Joi.object({
  requirements: Joi.string().min(10).max(20000).required()
});

export const candidateScreenSchema = Joi.object({
  jobTitle: Joi.string().trim().min(2).max(140).required(),
  requiredSkills: Joi.alternatives().try(
    Joi.array().items(Joi.string().trim().max(80)),
    Joi.string().max(5000).allow('', null)
  ).optional(),
  requiredExperience: Joi.string().trim().max(100).allow('', null).optional(),
  education: Joi.string().trim().max(120).allow('', null).optional(),
  preferredLocation: Joi.string().trim().max(120).allow('', null).optional(),
  additionalRequirements: Joi.string().trim().max(20000).allow('', null).optional(),
  candidatesRequired: Joi.number().integer().min(1).max(100).default(5),
  resumeIds: Joi.array().items(Joi.string()).optional()
});

export const improveSummarySchema = Joi.object({
  summary: Joi.string().trim().min(10).max(5000).required(),
  jobDescription: Joi.string().max(20000).allow('', null).optional()
});

export const improveBulletSchema = Joi.object({
  bullet: Joi.string().trim().min(10).max(2000).required(),
  jobDescription: Joi.string().max(20000).allow('', null).optional()
});

export const improveResumeSchema = Joi.object({
  resumeId: Joi.string().optional(),
  resumeText: Joi.string().min(50).max(20000).optional(),
  jobDescription: Joi.string().max(20000).allow('', null).optional()
}).or('resumeId', 'resumeText');

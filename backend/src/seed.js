"use strict";
/**
 * Demonstration seed data (idempotent).
 *
 * Jobs are CLEARLY LABELLED SAMPLE LISTINGS (is_sample = true) with fictional companies; their
 * "apply" links open a public job-board SEARCH for similar real roles. Learning resources point to
 * genuine, well-known free documentation and courses.
 */
const { SKILLS, JOBS, LEARNING_RESOURCES, RESUME_TEMPLATES } = require("./seedData.json");

async function seedDemoData(db) {
  const { Job, JobSkill, LearningResource, ResumeTemplate, Skill } = db.models;
  const counts = { skills: 0, jobs: 0, resources: 0, templates: 0 };
  return db.sequelize.transaction(async (transaction) => {
    const byName = new Map((await Skill.findAll({ transaction })).map((s) => [s.name.toLowerCase(), s]));
    async function getSkill(name, category = "Other") {
      let skill = byName.get(name.toLowerCase());
      if (!skill) {
        skill = await Skill.create({ name, category }, { transaction });
        byName.set(name.toLowerCase(), skill);
        counts.skills += 1;
      }
      return skill;
    }
    for (const [category, names] of Object.entries(SKILLS)) for (const name of names) await getSkill(name, category);

    for (const { skills, ...data } of JOBS) {
      if (await Job.findOne({ where: { title: data.title, company: data.company }, transaction })) continue;
      const job = await Job.create({ ...data, is_sample: true, is_active: true }, { transaction });
      for (const [skillName, importance] of Object.entries(skills)) {
        await JobSkill.create({ job_id: job.id, skill_id: (await getSkill(skillName)).id, importance }, { transaction });
      }
      counts.jobs += 1;
    }

    for (const { skill, ...data } of LEARNING_RESOURCES) {
      if (await LearningResource.findOne({ where: { url: data.url }, transaction })) continue;
      await LearningResource.create({ ...data, skill_id: (await getSkill(skill)).id }, { transaction });
      counts.resources += 1;
    }

    for (const data of RESUME_TEMPLATES) {
      if (!(await ResumeTemplate.findOne({ where: { slug: data.slug }, transaction }))) {
        await ResumeTemplate.create(data, { transaction });
        counts.templates += 1;
      }
    }
    return counts;
  });
}

/** Create an administrator, or promote/reset an existing account. Returns true when created. */
async function createAdminAccount(db, email, password, name) {
  const { User } = db.models;
  email = email.trim().toLowerCase();
  let user = await User.findOne({ where: { email } });
  const created = !user;
  if (!user) user = User.build({ full_name: name, email });
  user.role = User.ROLE_ADMIN;
  user.set_password(password);
  await user.save();
  return created;
}

module.exports = { seedDemoData, createAdminAccount };

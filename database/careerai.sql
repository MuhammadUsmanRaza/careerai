-- =====================================================================
-- CareerAI database schema + demonstration data (MySQL 8.0+)
-- Generated from app/models by scripts/generate_sql.py — do not edit by hand.
-- Import:  mysql -u root -p < database/careerai.sql
-- WARNING: re-importing DROPS existing CareerAI tables and their data.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS careerai_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE careerai_db;
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `resume_sections`;
DROP TABLE IF EXISTS `interview_answers`;
DROP TABLE IF EXISTS `roadmap_items`;
DROP TABLE IF EXISTS `resume_analyses`;
DROP TABLE IF EXISTS `job_skills`;
DROP TABLE IF EXISTS `interview_questions`;
DROP TABLE IF EXISTS `generated_resumes`;
DROP TABLE IF EXISTS `user_skills`;
DROP TABLE IF EXISTS `resumes`;
DROP TABLE IF EXISTS `learning_roadmaps`;
DROP TABLE IF EXISTS `learning_resources`;
DROP TABLE IF EXISTS `jobs`;
DROP TABLE IF EXISTS `interviews`;
DROP TABLE IF EXISTS `career_recommendations`;
DROP TABLE IF EXISTS `users`;
DROP TABLE IF EXISTS `skills`;
DROP TABLE IF EXISTS `resume_templates`;

-- Table: resume_templates
CREATE TABLE resume_templates (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	slug VARCHAR(30) NOT NULL, 
	name VARCHAR(60) NOT NULL, 
	description VARCHAR(255) NOT NULL, 
	accent_color VARCHAR(7) NOT NULL, 
	font_family VARCHAR(30) NOT NULL, 
	is_ats_friendly BOOL NOT NULL, 
	is_active BOOL NOT NULL, 
	sort_order INTEGER NOT NULL, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: skills
CREATE TABLE skills (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	name VARCHAR(80) NOT NULL, 
	category VARCHAR(60) NOT NULL, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_skills_category ON skills (category);
CREATE UNIQUE INDEX ix_skills_name ON skills (name);

-- Table: users
CREATE TABLE users (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	full_name VARCHAR(120) NOT NULL, 
	email VARCHAR(255) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	`role` VARCHAR(20) NOT NULL, 
	is_active_account BOOL NOT NULL, 
	phone VARCHAR(30), 
	location VARCHAR(120), 
	headline VARCHAR(160), 
	bio TEXT, 
	education_level VARCHAR(60), 
	institution VARCHAR(160), 
	field_of_study VARCHAR(120), 
	graduation_year INTEGER, 
	interests TEXT, 
	career_goal VARCHAR(255), 
	linkedin_url VARCHAR(255), 
	github_url VARCHAR(255), 
	last_login_at DATETIME, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX ix_users_email ON users (email);
CREATE INDEX ix_users_role ON users (`role`);

-- Table: career_recommendations
CREATE TABLE career_recommendations (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	user_id INTEGER NOT NULL, 
	batch_id VARCHAR(32) NOT NULL, 
	career_title VARCHAR(120) NOT NULL, 
	match_score INTEGER NOT NULL, 
	reason TEXT NOT NULL, 
	required_skills JSON, 
	skills_to_develop JSON, 
	suggested_resources JSON, 
	outlook TEXT, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_career_recommendations_batch_id ON career_recommendations (batch_id);
CREATE INDEX ix_career_recommendations_created_at ON career_recommendations (created_at);
CREATE INDEX ix_career_recommendations_user_id ON career_recommendations (user_id);

-- Table: interviews
CREATE TABLE interviews (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	user_id INTEGER NOT NULL, 
	job_role VARCHAR(120) NOT NULL, 
	difficulty VARCHAR(10) NOT NULL, 
	total_questions INTEGER NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	overall_score INTEGER, 
	technical_score INTEGER, 
	communication_score INTEGER, 
	relevance_score INTEGER, 
	problem_solving_score INTEGER, 
	confidence_score INTEGER, 
	strengths JSON, 
	weaknesses JSON, 
	improvement_areas JSON, 
	study_topics JSON, 
	summary TEXT, 
	started_at DATETIME NOT NULL, 
	completed_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_interviews_started_at ON interviews (started_at);
CREATE INDEX ix_interviews_status ON interviews (status);
CREATE INDEX ix_interviews_user_id ON interviews (user_id);

-- Table: jobs
CREATE TABLE jobs (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	title VARCHAR(150) NOT NULL, 
	company VARCHAR(150) NOT NULL, 
	location VARCHAR(120) NOT NULL, 
	job_type VARCHAR(30) NOT NULL, 
	experience_level VARCHAR(30) NOT NULL, 
	salary_range VARCHAR(80), 
	description TEXT NOT NULL, 
	apply_url VARCHAR(500), 
	is_sample BOOL NOT NULL, 
	is_active BOOL NOT NULL, 
	created_by INTEGER, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_jobs_is_active ON jobs (is_active);
CREATE INDEX ix_jobs_job_type ON jobs (job_type);
CREATE INDEX ix_jobs_location ON jobs (location);
CREATE INDEX ix_jobs_title ON jobs (title);

-- Table: learning_resources
CREATE TABLE learning_resources (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	skill_id INTEGER, 
	title VARCHAR(200) NOT NULL, 
	url VARCHAR(500) NOT NULL, 
	provider VARCHAR(100) NOT NULL, 
	resource_type VARCHAR(30) NOT NULL, 
	level VARCHAR(20) NOT NULL, 
	is_free BOOL NOT NULL, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(skill_id) REFERENCES skills (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_learning_resources_skill_id ON learning_resources (skill_id);

-- Table: learning_roadmaps
CREATE TABLE learning_roadmaps (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	user_id INTEGER NOT NULL, 
	target_role VARCHAR(120) NOT NULL, 
	summary TEXT, 
	total_weeks INTEGER NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_learning_roadmaps_created_at ON learning_roadmaps (created_at);
CREATE INDEX ix_learning_roadmaps_user_id ON learning_roadmaps (user_id);

-- Table: resumes
CREATE TABLE resumes (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	user_id INTEGER NOT NULL, 
	original_filename VARCHAR(255) NOT NULL, 
	stored_filename VARCHAR(64) NOT NULL, 
	file_type VARCHAR(10) NOT NULL, 
	file_size INTEGER NOT NULL, 
	extracted_text LONGTEXT, 
	word_count INTEGER NOT NULL, 
	target_role VARCHAR(120), 
	uploaded_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	UNIQUE (stored_filename)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_resumes_uploaded_at ON resumes (uploaded_at);
CREATE INDEX ix_resumes_user_id ON resumes (user_id);

-- Table: user_skills
CREATE TABLE user_skills (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	user_id INTEGER NOT NULL, 
	skill_id INTEGER NOT NULL, 
	proficiency VARCHAR(20) NOT NULL, 
	source VARCHAR(20) NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_user_skill UNIQUE (user_id, skill_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(skill_id) REFERENCES skills (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_user_skills_skill_id ON user_skills (skill_id);
CREATE INDEX ix_user_skills_user_id ON user_skills (user_id);

-- Table: generated_resumes
CREATE TABLE generated_resumes (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	user_id INTEGER NOT NULL, 
	template_id INTEGER NOT NULL, 
	title VARCHAR(120) NOT NULL, 
	target_role VARCHAR(120), 
	full_name VARCHAR(120) NOT NULL, 
	email VARCHAR(255), 
	phone VARCHAR(40), 
	address VARCHAR(200), 
	linkedin_url VARCHAR(255), 
	portfolio_url VARCHAR(255), 
	summary TEXT, 
	pdf_filename VARCHAR(64), 
	pdf_generated_at DATETIME(6), 
	content_updated_at DATETIME(6) NOT NULL, 
	analysis_resume_id INTEGER, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(template_id) REFERENCES resume_templates (id) ON DELETE RESTRICT, 
	UNIQUE (pdf_filename), 
	FOREIGN KEY(analysis_resume_id) REFERENCES resumes (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_generated_resumes_template_id ON generated_resumes (template_id);
CREATE INDEX ix_generated_resumes_user_id ON generated_resumes (user_id);

-- Table: interview_questions
CREATE TABLE interview_questions (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	interview_id INTEGER NOT NULL, 
	question_number INTEGER NOT NULL, 
	question_text TEXT NOT NULL, 
	question_type VARCHAR(30) NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_interview_qnum UNIQUE (interview_id, question_number), 
	FOREIGN KEY(interview_id) REFERENCES interviews (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_interview_questions_interview_id ON interview_questions (interview_id);

-- Table: job_skills
CREATE TABLE job_skills (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	job_id INTEGER NOT NULL, 
	skill_id INTEGER NOT NULL, 
	importance VARCHAR(20) NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_job_skill UNIQUE (job_id, skill_id), 
	FOREIGN KEY(job_id) REFERENCES jobs (id) ON DELETE CASCADE, 
	FOREIGN KEY(skill_id) REFERENCES skills (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_job_skills_job_id ON job_skills (job_id);
CREATE INDEX ix_job_skills_skill_id ON job_skills (skill_id);

-- Table: resume_analyses
CREATE TABLE resume_analyses (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	resume_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	overall_score INTEGER NOT NULL, 
	summary TEXT, 
	section_scores JSON, 
	strengths JSON, 
	weaknesses JSON, 
	missing_skills JSON, 
	improvements JSON, 
	recommended_roles JSON, 
	detected_skills JSON, 
	model_name VARCHAR(60), 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(resume_id) REFERENCES resumes (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_resume_analyses_created_at ON resume_analyses (created_at);
CREATE INDEX ix_resume_analyses_resume_id ON resume_analyses (resume_id);
CREATE INDEX ix_resume_analyses_user_id ON resume_analyses (user_id);

-- Table: roadmap_items
CREATE TABLE roadmap_items (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	roadmap_id INTEGER NOT NULL, 
	stage VARCHAR(20) NOT NULL, 
	position INTEGER NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	description TEXT, 
	skill_name VARCHAR(80), 
	estimated_weeks INTEGER NOT NULL, 
	resources JSON, 
	is_completed BOOL NOT NULL, 
	completed_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(roadmap_id) REFERENCES learning_roadmaps (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_roadmap_items_roadmap_id ON roadmap_items (roadmap_id);

-- Table: interview_answers
CREATE TABLE interview_answers (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	question_id INTEGER NOT NULL, 
	answer_text TEXT NOT NULL, 
	score INTEGER NOT NULL, 
	technical_score INTEGER NOT NULL, 
	communication_score INTEGER NOT NULL, 
	relevance_score INTEGER NOT NULL, 
	problem_solving_score INTEGER NOT NULL, 
	confidence_score INTEGER NOT NULL, 
	feedback TEXT, 
	strengths JSON, 
	improvements JSON, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (question_id), 
	FOREIGN KEY(question_id) REFERENCES interview_questions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: resume_sections
CREATE TABLE resume_sections (
	id INTEGER NOT NULL AUTO_INCREMENT, 
	generated_resume_id INTEGER NOT NULL, 
	section_type VARCHAR(20) NOT NULL, 
	position INTEGER NOT NULL, 
	data JSON NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(generated_resume_id) REFERENCES generated_resumes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_resume_sections_order ON resume_sections (generated_resume_id, section_type, position);

SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- Demonstration data. Jobs are FICTIONAL SAMPLE LISTINGS (is_sample = 1);
-- their apply_url opens a genuine public job-board search for similar roles.
-- Learning resources link to genuine free documentation and courses.
-- ---------------------------------------------------------------------
-- skills: 48 rows
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (1, 'Python', 'Programming Languages', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (2, 'JavaScript', 'Programming Languages', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (3, 'TypeScript', 'Programming Languages', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (4, 'Java', 'Programming Languages', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (5, 'C++', 'Programming Languages', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (6, 'C#', 'Programming Languages', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (7, 'PHP', 'Programming Languages', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (8, 'SQL', 'Programming Languages', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (9, 'HTML', 'Web Development', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (10, 'CSS', 'Web Development', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (11, 'Bootstrap', 'Web Development', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (12, 'React', 'Web Development', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (13, 'Node.js', 'Web Development', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (14, 'Flask', 'Web Development', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (15, 'Django', 'Web Development', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (16, 'REST APIs', 'Web Development', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (17, 'MySQL', 'Databases', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (18, 'PostgreSQL', 'Databases', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (19, 'MongoDB', 'Databases', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (20, 'Pandas', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (21, 'NumPy', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (22, 'Data Visualization', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (23, 'Statistics', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (24, 'Machine Learning', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (25, 'Deep Learning', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (26, 'Scikit-learn', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (27, 'TensorFlow', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (28, 'Power BI', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (29, 'Excel', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (30, 'Tableau', 'Data & AI', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (31, 'Figma', 'Design', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (32, 'UI Design', 'Design', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (33, 'UX Research', 'Design', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (34, 'Wireframing', 'Design', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (35, 'Prototyping', 'Design', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (36, 'Git', 'DevOps & Cloud', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (37, 'Docker', 'DevOps & Cloud', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (38, 'Linux', 'DevOps & Cloud', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (39, 'AWS', 'DevOps & Cloud', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (40, 'CI/CD', 'DevOps & Cloud', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (41, 'Data Structures', 'Computer Science', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (42, 'Algorithms', 'Computer Science', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (43, 'OOP', 'Computer Science', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (44, 'Software Testing', 'Computer Science', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (45, 'Communication', 'Soft Skills', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (46, 'Teamwork', 'Soft Skills', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (47, 'Problem Solving', 'Soft Skills', '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `skills` (`id`, `name`, `category`, `created_at`, `updated_at`) VALUES (48, 'Agile', 'Soft Skills', '2026-11-13 10:36:47', '2026-11-13 10:36:47');

-- jobs: 12 rows
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (1, 'Junior Python Developer', 'Nimbus Labs', 'Lahore, Pakistan', 'Full-time', 'Junior', 'PKR 80k–120k / month', 'Build and maintain backend services and internal tools in Python. Work with REST APIs, relational databases and version control in a small agile team.', 'https://www.linkedin.com/jobs/search/?keywords=Junior%20Python%20Developer', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (2, 'Frontend Web Developer', 'PixelCraft Studio', 'Karachi, Pakistan', 'Full-time', 'Junior', 'PKR 70k–110k / month', 'Turn designs into responsive, accessible web pages. Collaborate with designers and backend engineers to ship user-facing features.', 'https://www.linkedin.com/jobs/search/?keywords=Frontend%20Web%20Developer', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (3, 'Web Development Intern', 'BrightPath Digital', 'Remote', 'Internship', 'Entry', 'Stipend', 'Three-month internship building landing pages and small web apps under mentorship.', 'https://www.linkedin.com/jobs/search/?keywords=Web%20Development%20Intern', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (4, 'Data Analyst', 'InsightWorks Analytics', 'Islamabad, Pakistan', 'Full-time', 'Entry', 'PKR 90k–130k / month', 'Clean, analyse and visualise business data. Build dashboards and present findings to stakeholders.', 'https://www.linkedin.com/jobs/search/?keywords=Data%20Analyst', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (5, 'Machine Learning Engineer', 'Cortex AI Solutions', 'Remote', 'Remote', 'Mid', 'USD 1,500–2,500 / month', 'Design, train and deploy machine learning models. Own data pipelines and model evaluation.', 'https://www.linkedin.com/jobs/search/?keywords=Machine%20Learning%20Engineer', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (6, 'Software Engineer (Java)', 'Vertex Systems', 'Lahore, Pakistan', 'Full-time', 'Junior', 'PKR 100k–150k / month', 'Develop enterprise applications in Java following clean-code and object-oriented principles.', 'https://www.linkedin.com/jobs/search/?keywords=Software%20Engineer%20%28Java%29', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (7, 'UI/UX Designer', 'Canvas & Co.', 'Karachi, Pakistan', 'Full-time', 'Junior', 'PKR 70k–100k / month', 'Research user needs and design intuitive interfaces from wireframes to high-fidelity prototypes.', 'https://www.linkedin.com/jobs/search/?keywords=UI/UX%20Designer', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (8, 'Full Stack Developer', 'StackForge', 'Remote', 'Contract', 'Mid', 'USD 20–30 / hour', 'Deliver end-to-end features across a React frontend and Node.js backend with a SQL database.', 'https://www.linkedin.com/jobs/search/?keywords=Full%20Stack%20Developer', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (9, 'DevOps Engineer', 'CloudNest', 'Islamabad, Pakistan', 'Full-time', 'Mid', 'PKR 180k–250k / month', 'Automate builds and deployments, manage cloud infrastructure and monitor production systems.', 'https://www.linkedin.com/jobs/search/?keywords=DevOps%20Engineer', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (10, 'Backend Developer (Django)', 'Orbit Commerce', 'Faisalabad, Pakistan', 'Part-time', 'Junior', 'PKR 50k–70k / month', 'Part-time role extending a Django e-commerce backend and its PostgreSQL database.', 'https://www.linkedin.com/jobs/search/?keywords=Backend%20Developer%20%28Django%29', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (11, 'Business Intelligence Intern', 'Metric Hub', 'Lahore, Pakistan', 'Internship', 'Entry', 'Stipend', 'Support the BI team by preparing reports and dashboards in Power BI and Excel.', 'https://www.linkedin.com/jobs/search/?keywords=Business%20Intelligence%20Intern', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `jobs` (`id`, `title`, `company`, `location`, `job_type`, `experience_level`, `salary_range`, `description`, `apply_url`, `is_sample`, `is_active`, `created_by`, `created_at`, `updated_at`) VALUES (12, 'QA Automation Engineer', 'TestRight Labs', 'Remote', 'Remote', 'Junior', 'USD 900–1,400 / month', 'Write automated tests for web applications and integrate them into CI pipelines.', 'https://www.linkedin.com/jobs/search/?keywords=QA%20Automation%20Engineer', 1, 1, NULL, '2026-11-13 10:36:47', '2026-11-13 10:36:47');

-- job_skills: 82 rows
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (1, 1, 1, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (2, 1, 14, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (3, 1, 8, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (4, 1, 36, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (5, 1, 16, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (6, 1, 37, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (7, 1, 44, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (8, 2, 9, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (9, 2, 10, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (10, 2, 2, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (11, 2, 12, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (12, 2, 11, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (13, 2, 36, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (14, 2, 31, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (15, 3, 9, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (16, 3, 10, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (17, 3, 2, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (18, 3, 36, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (19, 3, 11, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (20, 4, 8, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (21, 4, 29, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (22, 4, 1, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (23, 4, 20, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (24, 4, 22, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (25, 4, 28, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (26, 4, 23, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (27, 4, 45, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (28, 5, 1, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (29, 5, 24, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (30, 5, 26, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (31, 5, 21, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (32, 5, 20, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (33, 5, 25, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (34, 5, 27, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (35, 5, 37, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (36, 5, 23, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (37, 6, 4, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (38, 6, 43, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (39, 6, 8, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (40, 6, 41, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (41, 6, 42, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (42, 6, 36, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (43, 6, 44, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (44, 7, 31, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (45, 7, 32, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (46, 7, 33, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (47, 7, 34, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (48, 7, 35, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (49, 7, 9, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (50, 7, 10, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (51, 7, 45, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (52, 8, 2, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (53, 8, 12, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (54, 8, 13, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (55, 8, 17, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (56, 8, 16, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (57, 8, 36, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (58, 8, 3, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (59, 8, 37, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (60, 9, 38, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (61, 9, 37, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (62, 9, 40, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (63, 9, 39, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (64, 9, 36, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (65, 9, 1, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (66, 10, 1, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (67, 10, 15, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (68, 10, 18, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (69, 10, 16, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (70, 10, 36, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (71, 10, 44, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (72, 11, 29, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (73, 11, 28, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (74, 11, 8, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (75, 11, 22, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (76, 11, 45, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (77, 12, 1, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (78, 12, 44, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (79, 12, 36, 'required');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (80, 12, 40, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (81, 12, 2, 'preferred');
INSERT INTO `job_skills` (`id`, `job_id`, `skill_id`, `importance`) VALUES (82, 12, 48, 'preferred');

-- learning_resources: 31 rows
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (1, 9, 'HTML: HyperText Markup Language', 'https://developer.mozilla.org/en-US/docs/Web/HTML', 'MDN Web Docs', 'Docs', 'beginner', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (2, 10, 'CSS: Cascading Style Sheets', 'https://developer.mozilla.org/en-US/docs/Web/CSS', 'MDN Web Docs', 'Docs', 'beginner', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (3, 2, 'JavaScript Guide', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide', 'MDN Web Docs', 'Docs', 'beginner', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (4, 2, 'The Modern JavaScript Tutorial', 'https://javascript.info/', 'javascript.info', 'Tutorial', 'intermediate', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (5, 3, 'The TypeScript Handbook', 'https://www.typescriptlang.org/docs/handbook/intro.html', 'TypeScript', 'Docs', 'intermediate', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (6, 1, 'The Python Tutorial', 'https://docs.python.org/3/tutorial/', 'Python.org', 'Docs', 'beginner', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (7, 14, 'Flask Tutorial', 'https://flask.palletsprojects.com/en/stable/tutorial/', 'Pallets Projects', 'Tutorial', 'intermediate', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (8, 15, 'Writing your first Django app', 'https://docs.djangoproject.com/en/stable/intro/tutorial01/', 'Django Project', 'Tutorial', 'intermediate', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (9, 12, 'Learn React', 'https://react.dev/learn', 'react.dev', 'Docs', 'intermediate', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (10, 13, 'Introduction to Node.js', 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs', 'Node.js', 'Docs', 'intermediate', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (11, 11, 'Bootstrap 5 Documentation', 'https://getbootstrap.com/docs/5.3/getting-started/introduction/', 'Bootstrap', 'Docs', 'beginner', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (12, 16, 'HTTP overview', 'https://developer.mozilla.org/en-US/docs/Web/HTTP', 'MDN Web Docs', 'Docs', 'intermediate', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (13, 4, 'Learn Java', 'https://dev.java/learn/', 'dev.java (Oracle)', 'Tutorial', 'beginner', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (14, 8, 'SQL Tutorial', 'https://www.w3schools.com/sql/', 'W3Schools', 'Tutorial', 'beginner', 1, '2026-11-13 10:36:47', '2026-11-13 10:36:47');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (15, 17, 'MySQL Tutorial (Reference Manual)', 'https://dev.mysql.com/doc/refman/8.0/en/tutorial.html', 'Oracle MySQL', 'Docs', 'beginner', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (16, 18, 'PostgreSQL Tutorial', 'https://www.postgresql.org/docs/current/tutorial.html', 'PostgreSQL', 'Docs', 'intermediate', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (17, 36, 'Pro Git Book', 'https://git-scm.com/book/en/v2', 'git-scm.com', 'Book', 'beginner', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (18, 37, 'Docker Get Started', 'https://docs.docker.com/get-started/', 'Docker', 'Docs', 'intermediate', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (19, 20, 'Pandas Getting Started Tutorials', 'https://pandas.pydata.org/docs/getting_started/intro_tutorials/index.html', 'pandas', 'Tutorial', 'beginner', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (20, 21, 'NumPy: Learn', 'https://numpy.org/learn/', 'NumPy', 'Docs', 'beginner', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (21, 24, 'Machine Learning Crash Course', 'https://developers.google.com/machine-learning/crash-course', 'Google', 'Course', 'intermediate', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (22, 26, 'scikit-learn Tutorials', 'https://scikit-learn.org/stable/tutorial/index.html', 'scikit-learn', 'Tutorial', 'intermediate', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (23, 27, 'TensorFlow Tutorials', 'https://www.tensorflow.org/tutorials', 'TensorFlow', 'Tutorial', 'advanced', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (24, 25, 'PyTorch Tutorials', 'https://pytorch.org/tutorials/', 'PyTorch', 'Tutorial', 'advanced', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (25, 23, 'Statistics and Probability', 'https://www.khanacademy.org/math/statistics-probability', 'Khan Academy', 'Course', 'beginner', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (26, 28, 'Power BI training', 'https://learn.microsoft.com/en-us/training/powerplatform/power-bi', 'Microsoft Learn', 'Course', 'beginner', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (27, 44, 'pytest: Get Started', 'https://docs.pytest.org/en/stable/getting-started.html', 'pytest', 'Docs', 'intermediate', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (28, 42, 'freeCodeCamp Curriculum', 'https://www.freecodecamp.org/learn', 'freeCodeCamp', 'Course', 'beginner', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (29, 48, 'Agile Coach', 'https://www.atlassian.com/agile', 'Atlassian', 'Tutorial', 'beginner', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (30, 31, 'Figma Help Center', 'https://help.figma.com/hc/en-us', 'Figma', 'Docs', 'beginner', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `learning_resources` (`id`, `skill_id`, `title`, `url`, `provider`, `resource_type`, `level`, `is_free`, `created_at`, `updated_at`) VALUES (31, 39, 'AWS Skill Builder & Digital Training', 'https://aws.amazon.com/training/digital/', 'Amazon Web Services', 'Course', 'intermediate', 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');

-- resume_templates: 5 rows
INSERT INTO `resume_templates` (`id`, `slug`, `name`, `description`, `accent_color`, `font_family`, `is_ats_friendly`, `is_active`, `sort_order`, `created_at`, `updated_at`) VALUES (1, 'modern', 'Modern', 'Clean sans-serif layout with an indigo accent and underlined section headings.', '#4f46e5', 'Helvetica', 0, 1, 0, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `resume_templates` (`id`, `slug`, `name`, `description`, `accent_color`, `font_family`, `is_ats_friendly`, `is_active`, `sort_order`, `created_at`, `updated_at`) VALUES (2, 'professional', 'Professional', 'Classic serif typography with a centred header — suits corporate roles.', '#1f2a44', 'Times-Roman', 0, 1, 1, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `resume_templates` (`id`, `slug`, `name`, `description`, `accent_color`, `font_family`, `is_ats_friendly`, `is_active`, `sort_order`, `created_at`, `updated_at`) VALUES (3, 'minimal', 'Minimal', 'Lots of white space, grey headings and no decoration.', '#374151', 'Helvetica', 0, 1, 2, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `resume_templates` (`id`, `slug`, `name`, `description`, `accent_color`, `font_family`, `is_ats_friendly`, `is_active`, `sort_order`, `created_at`, `updated_at`) VALUES (4, 'creative', 'Creative', 'Bold purple header band — good for design and portfolio-driven roles.', '#7c3aed', 'Helvetica', 0, 1, 3, '2026-11-13 10:36:48', '2026-11-13 10:36:48');
INSERT INTO `resume_templates` (`id`, `slug`, `name`, `description`, `accent_color`, `font_family`, `is_ats_friendly`, `is_active`, `sort_order`, `created_at`, `updated_at`) VALUES (5, 'ats', 'ATS-friendly', 'Plain black text, standard headings, single column, no colours or graphics — parses reliably in applicant tracking systems.', '#000000', 'Helvetica', 1, 1, 4, '2026-11-13 10:36:48', '2026-11-13 10:36:48');

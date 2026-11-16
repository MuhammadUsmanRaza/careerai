"""Demonstration seed data.

* Skills are a general catalogue.
* Jobs are CLEARLY LABELLED SAMPLE LISTINGS (is_sample=True) with fictional companies.
  Their "apply" links open a genuine public job-board SEARCH for similar real roles;
  CareerAI is not connected to a live job API.
* Learning resources point to genuine, well-known free documentation and courses.
"""
from urllib.parse import quote

SKILLS = {
    "Programming Languages": ["Python", "JavaScript", "TypeScript", "Java", "C++", "C#", "PHP", "SQL"],
    "Web Development": ["HTML", "CSS", "Bootstrap", "React", "Node.js", "Flask", "Django", "REST APIs"],
    "Databases": ["MySQL", "PostgreSQL", "MongoDB"],
    "Data & AI": ["Pandas", "NumPy", "Data Visualization", "Statistics", "Machine Learning",
                  "Deep Learning", "Scikit-learn", "TensorFlow", "Power BI", "Excel", "Tableau"],
    "Design": ["Figma", "UI Design", "UX Research", "Wireframing", "Prototyping"],
    "DevOps & Cloud": ["Git", "Docker", "Linux", "AWS", "CI/CD"],
    "Computer Science": ["Data Structures", "Algorithms", "OOP", "Software Testing"],
    "Soft Skills": ["Communication", "Teamwork", "Problem Solving", "Agile"],
}


def _search_url(title):
    return f"https://www.linkedin.com/jobs/search/?keywords={quote(title)}"


# (title, company, location, job_type, level, salary, description, {skill: importance})
JOBS = [
    ("Junior Python Developer", "Nimbus Labs", "Lahore, Pakistan", "Full-time", "Junior", "PKR 80k–120k / month",
     "Build and maintain backend services and internal tools in Python. Work with REST APIs, relational "
     "databases and version control in a small agile team.",
     {"Python": "required", "Flask": "required", "SQL": "required", "Git": "required",
      "REST APIs": "required", "Docker": "preferred", "Software Testing": "preferred"}),
    ("Frontend Web Developer", "PixelCraft Studio", "Karachi, Pakistan", "Full-time", "Junior", "PKR 70k–110k / month",
     "Turn designs into responsive, accessible web pages. Collaborate with designers and backend engineers "
     "to ship user-facing features.",
     {"HTML": "required", "CSS": "required", "JavaScript": "required", "React": "required",
      "Bootstrap": "preferred", "Git": "required", "Figma": "preferred"}),
    ("Web Development Intern", "BrightPath Digital", "Remote", "Internship", "Entry", "Stipend",
     "Three-month internship building landing pages and small web apps under mentorship.",
     {"HTML": "required", "CSS": "required", "JavaScript": "required", "Git": "preferred",
      "Bootstrap": "preferred"}),
    ("Data Analyst", "InsightWorks Analytics", "Islamabad, Pakistan", "Full-time", "Entry", "PKR 90k–130k / month",
     "Clean, analyse and visualise business data. Build dashboards and present findings to stakeholders.",
     {"SQL": "required", "Excel": "required", "Python": "required", "Pandas": "required",
      "Data Visualization": "required", "Power BI": "preferred", "Statistics": "required",
      "Communication": "preferred"}),
    ("Machine Learning Engineer", "Cortex AI Solutions", "Remote", "Remote", "Mid", "USD 1,500–2,500 / month",
     "Design, train and deploy machine learning models. Own data pipelines and model evaluation.",
     {"Python": "required", "Machine Learning": "required", "Scikit-learn": "required",
      "NumPy": "required", "Pandas": "required", "Deep Learning": "preferred", "TensorFlow": "preferred",
      "Docker": "preferred", "Statistics": "required"}),
    ("Software Engineer (Java)", "Vertex Systems", "Lahore, Pakistan", "Full-time", "Junior", "PKR 100k–150k / month",
     "Develop enterprise applications in Java following clean-code and object-oriented principles.",
     {"Java": "required", "OOP": "required", "SQL": "required", "Data Structures": "required",
      "Algorithms": "required", "Git": "required", "Software Testing": "preferred"}),
    ("UI/UX Designer", "Canvas & Co.", "Karachi, Pakistan", "Full-time", "Junior", "PKR 70k–100k / month",
     "Research user needs and design intuitive interfaces from wireframes to high-fidelity prototypes.",
     {"Figma": "required", "UI Design": "required", "UX Research": "required", "Wireframing": "required",
      "Prototyping": "required", "HTML": "preferred", "CSS": "preferred", "Communication": "preferred"}),
    ("Full Stack Developer", "StackForge", "Remote", "Contract", "Mid", "USD 20–30 / hour",
     "Deliver end-to-end features across a React frontend and Node.js backend with a SQL database.",
     {"JavaScript": "required", "React": "required", "Node.js": "required", "MySQL": "required",
      "REST APIs": "required", "Git": "required", "TypeScript": "preferred", "Docker": "preferred"}),
    ("DevOps Engineer", "CloudNest", "Islamabad, Pakistan", "Full-time", "Mid", "PKR 180k–250k / month",
     "Automate builds and deployments, manage cloud infrastructure and monitor production systems.",
     {"Linux": "required", "Docker": "required", "CI/CD": "required", "AWS": "required",
      "Git": "required", "Python": "preferred"}),
    ("Backend Developer (Django)", "Orbit Commerce", "Faisalabad, Pakistan", "Part-time", "Junior", "PKR 50k–70k / month",
     "Part-time role extending a Django e-commerce backend and its PostgreSQL database.",
     {"Python": "required", "Django": "required", "PostgreSQL": "required", "REST APIs": "required",
      "Git": "required", "Software Testing": "preferred"}),
    ("Business Intelligence Intern", "Metric Hub", "Lahore, Pakistan", "Internship", "Entry", "Stipend",
     "Support the BI team by preparing reports and dashboards in Power BI and Excel.",
     {"Excel": "required", "Power BI": "required", "SQL": "preferred", "Data Visualization": "required",
      "Communication": "preferred"}),
    ("QA Automation Engineer", "TestRight Labs", "Remote", "Remote", "Junior", "USD 900–1,400 / month",
     "Write automated tests for web applications and integrate them into CI pipelines.",
     {"Python": "required", "Software Testing": "required", "Git": "required", "CI/CD": "preferred",
      "JavaScript": "preferred", "Agile": "preferred"}),
]

JOBS = [
    {"title": t, "company": c, "location": loc, "job_type": jt, "experience_level": lvl,
     "salary_range": sal, "description": d, "apply_url": _search_url(t), "skills": sk}
    for (t, c, loc, jt, lvl, sal, d, sk) in JOBS
]

# (skill, title, url, provider, type, level)
LEARNING_RESOURCES = [
    ("HTML", "HTML: HyperText Markup Language", "https://developer.mozilla.org/en-US/docs/Web/HTML", "MDN Web Docs", "Docs", "beginner"),
    ("CSS", "CSS: Cascading Style Sheets", "https://developer.mozilla.org/en-US/docs/Web/CSS", "MDN Web Docs", "Docs", "beginner"),
    ("JavaScript", "JavaScript Guide", "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide", "MDN Web Docs", "Docs", "beginner"),
    ("JavaScript", "The Modern JavaScript Tutorial", "https://javascript.info/", "javascript.info", "Tutorial", "intermediate"),
    ("TypeScript", "The TypeScript Handbook", "https://www.typescriptlang.org/docs/handbook/intro.html", "TypeScript", "Docs", "intermediate"),
    ("Python", "The Python Tutorial", "https://docs.python.org/3/tutorial/", "Python.org", "Docs", "beginner"),
    ("Flask", "Flask Tutorial", "https://flask.palletsprojects.com/en/stable/tutorial/", "Pallets Projects", "Tutorial", "intermediate"),
    ("Django", "Writing your first Django app", "https://docs.djangoproject.com/en/stable/intro/tutorial01/", "Django Project", "Tutorial", "intermediate"),
    ("React", "Learn React", "https://react.dev/learn", "react.dev", "Docs", "intermediate"),
    ("Node.js", "Introduction to Node.js", "https://nodejs.org/en/learn/getting-started/introduction-to-nodejs", "Node.js", "Docs", "intermediate"),
    ("Bootstrap", "Bootstrap 5 Documentation", "https://getbootstrap.com/docs/5.3/getting-started/introduction/", "Bootstrap", "Docs", "beginner"),
    ("REST APIs", "HTTP overview", "https://developer.mozilla.org/en-US/docs/Web/HTTP", "MDN Web Docs", "Docs", "intermediate"),
    ("Java", "Learn Java", "https://dev.java/learn/", "dev.java (Oracle)", "Tutorial", "beginner"),
    ("SQL", "SQL Tutorial", "https://www.w3schools.com/sql/", "W3Schools", "Tutorial", "beginner"),
    ("MySQL", "MySQL Tutorial (Reference Manual)", "https://dev.mysql.com/doc/refman/8.0/en/tutorial.html", "Oracle MySQL", "Docs", "beginner"),
    ("PostgreSQL", "PostgreSQL Tutorial", "https://www.postgresql.org/docs/current/tutorial.html", "PostgreSQL", "Docs", "intermediate"),
    ("Git", "Pro Git Book", "https://git-scm.com/book/en/v2", "git-scm.com", "Book", "beginner"),
    ("Docker", "Docker Get Started", "https://docs.docker.com/get-started/", "Docker", "Docs", "intermediate"),
    ("Pandas", "Pandas Getting Started Tutorials", "https://pandas.pydata.org/docs/getting_started/intro_tutorials/index.html", "pandas", "Tutorial", "beginner"),
    ("NumPy", "NumPy: Learn", "https://numpy.org/learn/", "NumPy", "Docs", "beginner"),
    ("Machine Learning", "Machine Learning Crash Course", "https://developers.google.com/machine-learning/crash-course", "Google", "Course", "intermediate"),
    ("Scikit-learn", "scikit-learn Tutorials", "https://scikit-learn.org/stable/tutorial/index.html", "scikit-learn", "Tutorial", "intermediate"),
    ("TensorFlow", "TensorFlow Tutorials", "https://www.tensorflow.org/tutorials", "TensorFlow", "Tutorial", "advanced"),
    ("Deep Learning", "PyTorch Tutorials", "https://pytorch.org/tutorials/", "PyTorch", "Tutorial", "advanced"),
    ("Statistics", "Statistics and Probability", "https://www.khanacademy.org/math/statistics-probability", "Khan Academy", "Course", "beginner"),
    ("Power BI", "Power BI training", "https://learn.microsoft.com/en-us/training/powerplatform/power-bi", "Microsoft Learn", "Course", "beginner"),
    ("Software Testing", "pytest: Get Started", "https://docs.pytest.org/en/stable/getting-started.html", "pytest", "Docs", "intermediate"),
    ("Algorithms", "freeCodeCamp Curriculum", "https://www.freecodecamp.org/learn", "freeCodeCamp", "Course", "beginner"),
    ("Agile", "Agile Coach", "https://www.atlassian.com/agile", "Atlassian", "Tutorial", "beginner"),
    ("Figma", "Figma Help Center", "https://help.figma.com/hc/en-us", "Figma", "Docs", "beginner"),
    ("AWS", "AWS Skill Builder & Digital Training", "https://aws.amazon.com/training/digital/", "Amazon Web Services", "Course", "intermediate"),
]

LEARNING_RESOURCES = [
    {"skill": s, "title": t, "url": u, "provider": p, "resource_type": rt, "level": lvl}
    for (s, t, u, p, rt, lvl) in LEARNING_RESOURCES
]

# Resume Builder templates (slug, name, description, accent colour, PDF font, ATS-friendly)
RESUME_TEMPLATES = [
    ("modern", "Modern", "Clean sans-serif layout with an indigo accent and underlined section headings.",
     "#4f46e5", "Helvetica", False),
    ("professional", "Professional", "Classic serif typography with a centred header — suits corporate roles.",
     "#1f2a44", "Times-Roman", False),
    ("minimal", "Minimal", "Lots of white space, grey headings and no decoration.",
     "#374151", "Helvetica", False),
    ("creative", "Creative", "Bold purple header band — good for design and portfolio-driven roles.",
     "#7c3aed", "Helvetica", False),
    ("ats", "ATS-friendly", "Plain black text, standard headings, single column, no colours or graphics — "
     "parses reliably in applicant tracking systems.", "#000000", "Helvetica", True),
]
RESUME_TEMPLATES = [
    {"slug": s, "name": n, "description": d, "accent_color": c, "font_family": f, "is_ats_friendly": ats,
     "sort_order": i}
    for i, (s, n, d, c, f, ats) in enumerate(RESUME_TEMPLATES)
]

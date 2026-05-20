import os, bcrypt, psycopg2

env_path = r'c:\Files\Projects\Personal\project-diary-next\.env.local'
db_url = None
with open(env_path) as f:
    for line in f:
        if line.startswith('DATABASE_URL='):
            db_url = line.split('=', 1)[1].strip().strip('"\'')

pw = 'admin'
salt = bcrypt.gensalt(rounds=10)
pw_hash = bcrypt.hashpw(pw.encode(), salt).decode()

conn = psycopg2.connect(db_url)
cur = conn.cursor()
cur.execute(
    'INSERT INTO users (name, email, password_hash, role) VALUES (%s, %s, %s, %s) ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, name = EXCLUDED.name',
    ('Mukund Agarwal', 'admin@spspices.com', pw_hash, 'admin')
)
conn.commit()
print('User seeded: admin@spspices.com / admin')
cur.close()
conn.close()

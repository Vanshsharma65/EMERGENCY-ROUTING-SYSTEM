from flask import Flask, request, jsonify, render_template
from flask_cors import CORS
import sqlite3
import json
import hashlib
from datetime import datetime
import os

app = Flask(__name__)
CORS(app)

# Database initialization
def init_db():
    conn = sqlite3.connect('live_map.db')
    c = conn.cursor()
    
    # Users table
    c.execute('''CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        lat REAL,
        lng REAL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )''')
    
    # Nodes table (graph nodes)
    c.execute('''CREATE TABLE IF NOT EXISTS nodes (
        id TEXT PRIMARY KEY,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        name TEXT
    )''')
    
    # Edges table (graph edges)
    c.execute('''CREATE TABLE IF NOT EXISTS edges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_node TEXT NOT NULL,
        to_node TEXT NOT NULL,
        weight REAL NOT NULL,
        type TEXT NOT NULL, -- walk, bike, car, bus
        FOREIGN KEY(from_node) REFERENCES nodes(id),
        FOREIGN KEY(to_node) REFERENCES nodes(id)
    )''')
    
    # Services table
    c.execute('''CREATE TABLE IF NOT EXISTS services (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL, -- hospital, restaurant, petrol
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        address TEXT
    )''')
    
    conn.commit()
    conn.close()

# Load sample data
def load_sample_data():
    conn = sqlite3.connect('live_map.db')
    c = conn.cursor()
    
    # Sample nodes
    sample_nodes = [
        ('node_1', 28.6139, 77.2090, 'Central Point'),
        ('node_2', 28.6150, 77.2110, 'North Point'),
        ('node_3', 28.6120, 77.2070, 'South Point'),
        ('node_4', 28.6160, 77.2130, 'East Point'),
        ('node_5', 28.6100, 77.2050, 'West Point'),
    ]
    
    c.executemany('INSERT OR IGNORE INTO nodes VALUES (?,?,?,?)', sample_nodes)
    
    # Sample edges
    sample_edges = [
        ('node_1', 'node_2', 0.5, 'walk'),
        ('node_1', 'node_2', 0.3, 'bike'),
        ('node_1', 'node_2', 0.2, 'car'),
        ('node_1', 'node_3', 0.4, 'walk'),
        ('node_1', 'node_3', 0.25, 'bike'),
        ('node_1', 'node_3', 0.15, 'car'),
        ('node_2', 'node_4', 0.6, 'walk'),
        ('node_2', 'node_4', 0.4, 'bike'),
        ('node_2', 'node_4', 0.25, 'car'),
        ('node_3', 'node_5', 0.7, 'walk'),
        ('node_3', 'node_5', 0.45, 'bike'),
        ('node_3', 'node_5', 0.3, 'car'),
    ]
    
    c.executemany('INSERT OR IGNORE INTO edges (from_node, to_node, weight, type) VALUES (?,?,?,?)', sample_edges)
    
    # Sample services
    sample_services = [
        ('Apollo Hospital', 'hospital', 28.6155, 77.2105, 'Near Central Point'),
        ('Max Hospital', 'hospital', 28.6125, 77.2080, 'South Area'),
        ('Saravana Bhavan', 'restaurant', 28.6145, 77.2120, 'North Food Street'),
        ('Dominos', 'restaurant', 28.6115, 77.2065, 'West Plaza'),
        ('HP Petrol Pump', 'petrol', 28.6165, 77.2140, 'East Highway'),
        ('Indian Oil', 'petrol', 28.6095, 77.2045, 'West Station'),
    ]
    
    c.executemany('INSERT OR IGNORE INTO services (name, type, lat, lng, address) VALUES (?,?,?,?,?)', sample_services)
    
    conn.commit()
    conn.close()

@app.route('/')
def index():
    return app.send_static_file('index.html')

@app.route('/api/register', methods=['POST'])
def register():
    data = request.json
    conn = sqlite3.connect('live_map.db')
    c = conn.cursor()
    
    try:
        # Hash password
        password_hash = hashlib.sha256(data['password'].encode()).hexdigest()
        
        c.execute('INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
                 (data['name'], data['email'], password_hash))
        conn.commit()
        return jsonify({'success': True, 'message': 'User registered successfully'})
    except sqlite3.IntegrityError:
        return jsonify({'success': False, 'message': 'Email already exists'})
    finally:
        conn.close()

@app.route('/api/login', methods=['POST'])
def login():
    data = request.json
    conn = sqlite3.connect('live_map.db')
    c = conn.cursor()
    
    password_hash = hashlib.sha256(data['password'].encode()).hexdigest()
    c.execute('SELECT id, name, email FROM users WHERE email = ? AND password = ?',
             (data['email'], password_hash))
    user = c.fetchone()
    conn.close()
    
    if user:
        return jsonify({
            'success': True,
            'user': {'id': user[0], 'name': user[1], 'email': user[2]}
        })
    return jsonify({'success': False, 'message': 'Invalid credentials'})

@app.route('/api/update-location', methods=['POST'])
def update_location():
    data = request.json
    conn = sqlite3.connect('live_map.db')
    c = conn.cursor()
    
    c.execute('UPDATE users SET lat = ?, lng = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
             (data['lat'], data['lng'], data['userId']))
    conn.commit()
    conn.close()
    
    return jsonify({'success': True})

@app.route('/api/graph')
def get_graph():
    conn = sqlite3.connect('live_map.db')
    c = conn.cursor()
    
    c.execute('SELECT id, lat, lng, name FROM nodes')
    nodes = [{'id': row[0], 'lat': row[1], 'lng': row[2], 'name': row[3]} for row in c.fetchall()]
    
    c.execute('SELECT from_node, to_node, weight, type FROM edges')
    edges = [{'from': row[0], 'to': row[1], 'weight': row[2], 'type': row[3]} for row in c.fetchall()]
    
    conn.close()
    return jsonify({'nodes': nodes, 'edges': edges})

@app.route('/api/nearby/<service_type>', methods=['POST'])
def nearby_services(service_type):
    data = request.json
    lat, lng = data['lat'], data['lng']
    
    conn = sqlite3.connect('live_map.db')
    c = conn.cursor()
    
    # Find services within 2km radius (simplified distance calculation)
    c.execute('''SELECT name, lat, lng, address FROM services 
                 WHERE type = ? AND 
                 (6371 * acos(cos(radians(?)) * cos(radians(lat)) * 
                 cos(radians(lng) - radians(?)) + sin(radians(?)) * 
                 sin(radians(lat)))) < 2''', 
             (service_type, lat, lng, lat))
    
    services = []
    for row in c.fetchall():
        services.append({
            'name': row[0],
            'lat': row[1],
            'lng': row[2],
            'address': row[3]
        })
    
    conn.close()
    return jsonify(services)

if __name__ == '__main__':
    init_db()
    load_sample_data()
    app.run(debug=True, port=5000)
class LiveMapApp {
    constructor() {
        this.map = null;
        this.currentLocation = null;
        this.userMarker = null;
        this.routeLayer = null;
        this.nearbyMarkers = [];
        this.graph = null;
        this.isLoggedIn = false;
        this.currentUser = null;
        
        this.init();
    }

    init() {
        this.setupEventListeners();
        this.showAuthModal();
        this.loadGraphData();
    }

    setupEventListeners() {
        // Auth modal
        document.querySelector('.close').addEventListener('click', () => this.hideAuthModal());
        document.getElementById('loginForm').addEventListener('submit', (e) => this.handleLogin(e));
        document.getElementById('registerForm').addEventListener('submit', (e) => this.handleRegister(e));
        document.getElementById('logoutBtn').addEventListener('click', () => this.logout());

        // Navigation
        document.getElementById('findRouteBtn').addEventListener('click', () => this.findRoute());
        document.querySelectorAll('.service-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.findNearbyServices(e.target.dataset.type));
        });
        document.getElementById('clearRouteBtn').addEventListener('click', () => this.clearRoute());
    }

    async loadGraphData() {
        try {
            const response = await fetch('/api/graph');
            const data = await response.json();
            this.graph = this.buildGraph(data.nodes, data.edges);
        } catch (error) {
            console.error('Failed to load graph:', error);
        }
    }

    buildGraph(nodes, edges) {
        const graph = {};
        edges.forEach(edge => {
            if (!graph[edge.from]) graph[edge.from] = [];
            if (!graph[edge.to]) graph[edge.to] = [];
            
            graph[edge.from].push({
                to: edge.to,
                weight: edge.weight,
                type: edge.type
            });
        });
        return graph;
    }

    showAuthModal() {
        document.getElementById('authModal').classList.remove('hidden');
    }

    hideAuthModal() {
        document.getElementById('authModal').classList.add('hidden');
    }

    async handleLogin(e) {
        e.preventDefault();
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;

        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });

            const data = await response.json();
            if (data.success) {
                this.currentUser = data.user;
                this.isLoggedIn = true;
                document.getElementById('userName').textContent = data.user.name;
                this.hideAuthModal();
                document.getElementById('mainApp').classList.remove('hidden');
                this.initMap();
                this.getCurrentLocation();
            } else {
                alert(data.message);
            }
        } catch (error) {
            alert('Login failed');
        }
    }

    async handleRegister(e) {
        e.preventDefault();
        const name = document.getElementById('regName').value;
        const email = document.getElementById('regEmail').value;
        const password = document.getElementById('regPassword').value;

        try {
            const response = await fetch('/api/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, password })
            });

            const data = await response.json();
            if (data.success) {
                alert('Registration successful! Please login.');
                this.showTab('login');
            } else {
                alert(data.message);
            }
        } catch (error) {
            alert('Registration failed');
        }
    }

    logout() {
        this.isLoggedIn = false;
        this.currentUser = null;
        document.getElementById('mainApp').classList.add('hidden');
        this.showAuthModal();
        if (this.map) {
            this.map.remove();
        }
    }

    showTab(tabName) {
        document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById(tabName).classList.add('active');
        event.target.classList.add('active');
    }

    initMap() {
        this.map = L.map('map').setView([28.6139, 77.2090], 13); // Default Delhi coordinates
        
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors'
        }).addTo(this.map);
    }

    async getCurrentLocation() {
        if (navigator.geolocation) {
            navigator.geolocation.watchPosition(
                (position) => {
                    this.currentLocation = {
                        lat: position.coords.latitude,
                        lng: position.coords.longitude
                    };
                    
                    document.getElementById('currentLocation').textContent = 
                        `Lat: ${this.currentLocation.lat.toFixed(4)}, Lng: ${this.currentLocation.lng.toFixed(4)}`;
                    
                    if (this.userMarker) {
                        this.userMarker.setLatLng(this.currentLocation);
                    } else {
                        this.userMarker = L.marker(this.currentLocation, {
                            icon: L.divIcon({
                                className: 'custom-marker',
                                html: '<i class="fas fa-map-marker-alt" style="color: #ff4757; font-size: 24px;"></i>',
                                iconSize: [30, 30]
                            })
                        }).addTo(this.map);
                    }
                    
                    this.map.setView(this.currentLocation, 15);
                    this.updateLiveLocation();
                },
                (error) => {
                    console.error('Geolocation error:', error);
                    document.getElementById('currentLocation').textContent = 'Location access denied';
                },
                { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
            );
        }
    }

    async updateLiveLocation() {
        if (this.currentUser && this.currentLocation) {
            await fetch('/api/update-location', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: this.currentUser.id,
                    lat: this.currentLocation.lat,
                    lng: this.currentLocation.lng
                })
            });
        }
    }

    async findRoute() {
        const start = document.getElementById('startPoint').value || 'current';
        const end = document.getElementById('endPoint').value;
        const mode = document.getElementById('travelMode').value;

        if (!end) {
            alert('Please enter destination');
            return;
        }

        this.clearRoute();

        // Find nearest nodes to start and end points
        const startNode = start === 'current' ? 
            this.findNearestNode(this.currentLocation) : 
            this.findNearestNode({ lat: 28.6139, lng: 77.2090 });

        const endNode = this.findNearestNode({ lat: 28.6339, lng: 77.2290 }); // Example destination

        const path = this.dijkstra(this.graph, startNode, endNode, mode);
        
        if (path.length > 1) {
            this.drawRoute(path);
            this.showRouteInfo(path, mode);
            document.getElementById('routeInfo').classList.remove('hidden');
        } else {
            alert('No route found');
        }
    }

    dijkstra(graph, start, end, mode) {
        const distances = {};
        const previous = {};
        const unvisited = new Set();

        // Initialize
        for (let node in graph) {
            distances[node] = Infinity;
            unvisited.add(node);
        }
        distances[start] = 0;

        while (unvisited.size > 0) {
            // Find node with minimum distance
            let current = null;
            let minDist = Infinity;
            for (let node of unvisited) {
                if (distances[node] < minDist) {
                    minDist = distances[node];
                    current = node;
                }
            }

            if (current === end) break;
            unvisited.delete(current);

            // Update neighbors
            for (let neighbor of graph[current]) {
                if (neighbor.type === mode || mode === 'car') { // Car can use all roads
                    const alt = distances[current] + neighbor.weight;
                    if (alt < distances[neighbor.to]) {
                        distances[neighbor.to] = alt;
                        previous[neighbor.to] = current;
                    }
                }
            }
        }

        // Reconstruct path
        const path = [];
        let current = end;
        while (current !== undefined) {
            path.unshift(current);
            current = previous[current];
        }

        return path;
    }

    findNearestNode(location) {
        // Simplified: return nearest node ID based on coordinates
        // In real app, you'd query database or use spatial index
        return 'node_1'; // Example
    }

    drawRoute(path) {
        const coordinates = path.map(nodeId => {
            // Convert nodeId to lat/lng (you'd have a node lookup)
            return [28.6139 + Math.random() * 0.01, 77.2090 + Math.random() * 0.01];
        });

        this.routeLayer = L.polyline(coordinates, {
            color: '#ff4757',
            weight: 6,
            opacity: 0.8
        }).addTo(this.map);

        this.map.fitBounds(this.routeLayer.getBounds());
    }

    showRouteInfo(path, mode) {
        const distance = path.length * 1.2; // km
        const time = mode === 'walk' ? distance * 12 : distance * 4; // minutes
        
        document.getElementById('routeStats').innerHTML = `
            <div><strong>Distance:</strong> ${distance.toFixed(1)} km</div>
            <div><strong>Time:</strong> ${time.toFixed(0)} min</div>
            <div><strong>Mode:</strong> ${mode}</div>
        `;
    }

    async findNearbyServices(type) {
        this.clearNearbyMarkers();
        
        try {
            const response = await fetch(`/api/nearby/${type}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(this.currentLocation)
            });

            const services = await response.json();
            
            services.forEach(service => {
                const marker = L.marker([service.lat, service.lng], {
                    icon: L.divIcon({
                        className: `service-marker-${type}`,
                        html: `<i class="fas fa-${type === 'hospital' ? 'hospital' : type === 'restaurant' ? 'utensils' : 'gas-pump'}" style="color: #2ed573; font-size: 20px;"></i>`,
                        iconSize: [30, 30]
                    })
                })
                .addTo(this.map)
                .bindPopup(`<b>${service.name}</b><br>${service.address}`);
                
                this.nearbyMarkers.push(marker);
            });
        } catch (error) {
            console.error('Failed to find nearby services:', error);
        }
    }

    clearNearbyMarkers() {
        this.nearbyMarkers.forEach(marker => this.map.removeLayer(marker));
        this.nearbyMarkers = [];
    }

    clearRoute() {
        if (this.routeLayer) {
            this.map.removeLayer(this.routeLayer);
            this.routeLayer = null;
        }
        document.getElementById('routeInfo').classList.add('hidden');
    }
}

// Initialize app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.app = new LiveMapApp();
});

// Tab switching function for modal
function showTab(tabName) {
    window.app.showTab(tabName);
}
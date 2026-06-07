// 1. Supabase Initialization Connectors
const SUPABASE_URL = "YOUR_SUPABASE_PROJECT_URL"; 
const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_PUBLIC_KEY"; 
const supabase = lib.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let savedStops = [];
let currentRole = "";
let watchId = null;
const alarmAudio = document.getElementById("alarm-audio");

// Bootstrap load configurations
fetchStops();

// Role Switch Assignment Configuration
function setRole(role) {
    currentRole = role;
    document.getElementById("driver-section").classList.toggle("hidden", role !== 'driver');
    console.log(Role assigned as: ${role});
}

// 2. Load stops from Supabase Database Engine
async function fetchStops() {
    const { data, error } = await supabase.from('saved_stops').select('*');
    if (error) return console.error("Database Error:", error);
    savedStops = data;
    renderStopsUI();
}

function renderStopsUI() {
    const listElement = document.getElementById("stopsList");
    listElement.innerHTML = "";
    savedStops.forEach(stop => {
        const li = document.createElement("li");
        li.innerHTML = `
            <div>
                <strong>${stop.name}</strong><br>
                <small>${stop.lat.toFixed(4)}, ${stop.lng.toFixed(4)}</small>
            </div>
            <button class="btn-delete" onclick="deleteStop('${stop.id}')">Delete</button>
        `;
        listElement.appendChild(li);
    });
}

// 3. Form Input Submission Handler 
document.getElementById("addStopBtn").addEventListener("click", async () => {
    const name = document.getElementById("stopName").value;
    const lat = parseFloat(document.getElementById("stopLat").value);
    const lng = parseFloat(document.getElementById("stopLng").value);

    if (!name || isNaN(lat) || isNaN(lng)) return alert("Verify coordinates and name targets.");

    const { error } = await supabase.from('saved_stops').insert([{ name, lat, lng }]);
    if (error) alert("Write Failure: " + error.message);

    document.getElementById("stopName").value = "";
    document.getElementById("stopLat").value = "";
    document.getElementById("stopLng").value = "";
});

// 4. Delete Stop Event Command
async function deleteStop(id) {
    const { error } = await supabase.from('saved_stops').delete().eq('id', id);
    if (error) alert("Deletion Error: " + error.message);
}

// 5. Setup Live Subscription Channel for dynamic stop synchronization
supabase
  .channel('public:saved_stops')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'saved_stops' }, () => {
      fetchStops();
  })
  .subscribe();

// 6. Haversine Distance Calculation Rule
function getDistanceInMeters(lat1, lon1, lat2, lon2) {
    const R = 6371e3; // Earth's Radius
    const phi1 = lat1 * Math.PI / 180;
    const phi2 = lat2 * Math.PI / 180;
    const dPhi = (lat2 - lat1) * Math.PI / 180;
    const dLambda = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(dPhi/2) * Math.sin(dPhi/2) +
              Math.cos(phi1) * Math.cos(phi2) *
              Math.sin(dLambda/2) * Math.sin(dLambda/2);
    return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))); 
}

// 7. Driver Tracking Engine Execution
document.getElementById("startTrackingBtn").addEventListener("click", () => {
    if (!navigator.geolocation) return alert("Browser drops GPS Geolocation APIs.");
    
    const statusTxt = document.getElementById("tracking-status");
    statusTxt.innerText = "Broadcasting Live...";
    statusTxt.style.color = "#2ecc71";

    watchId = navigator.geolocation.watchPosition(async (position) => {
        const busLat = position.coords.latitude;
        const busLng = position.coords.longitude;

        // Broadcast driver position data vector to database
        await supabase.from('trip_status').update({ bus_lat: busLat, bus_lng: busLng }).eq('id', 'trip_01');

        // Evaluate live proximity alerts
        savedStops.forEach(async (stop) => {
            const distance = getDistanceInMeters(busLat, busLng, stop.lat, stop.lng);
            if (distance <= 200) {
                await supabase.from('trip_status').update({ is_ringing: true, stop_name: stop.name }).eq('id', 'trip_01');
            }
        });
    }, (error) => console.error(error), { enableHighAccuracy: true, maximumAge: 0 });
});

// 8. Real-time Channel Synchronization to trigger/stop alert on both devices
supabase
  .channel('public:trip_status')
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trip_status' }, payload => {
      const data = payload.new;
      if (data.is_ringing) {
          document.getElementById("alarm-section").classList.remove("hidden");
          document.getElementById("approaching-stop-name").innerText = data.stop_name;
          alarmAudio.play().catch(() => console.log("Audio streaming context blocked waiting user click."));
      } else {
          document.getElementById("alarm-section").classList.add("hidden");
          alarmAudio.pause();
          alarmAudio.currentTime = 0; 
      }
  })
  .subscribe();

// 9. Coordinated Global Stop Action Event Handler
document.getElementById("stopAlarmBtn").addEventListener("click", async () => {
    await supabase.from('trip_status').update({ is_ringing: false, stop_name: "" }).eq('id', 'trip_01');
});
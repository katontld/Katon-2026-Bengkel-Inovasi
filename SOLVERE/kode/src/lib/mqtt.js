import mqtt from 'mqtt';

const MQTT_BROKER = import.meta.env.VITE_HIVEMQ_BROKER || 'demo.hivemq.cloud';
const MQTT_USERNAME = import.meta.env.VITE_HIVEMQ_USERNAME || 'demo';
const MQTT_PASSWORD = import.meta.env.VITE_HIVEMQ_PASSWORD || 'demo';
const MQTT_PORT = import.meta.env.VITE_HIVEMQ_PORT || 8884;
const MQTT_CONFIGURED = import.meta.env.VITE_HIVEMQ_BROKER ? true : false;

if (!MQTT_CONFIGURED) {
  console.warn('MQTT not configured. Demo mode enabled.');
}

let client = null;
let connectPromise = null;
const topicSubscribers = new Map();
const calibrationRequests = new Map();
const calibrationSaveRequests = new Map();

export const connectMQTT = () => {
  if (connectPromise) return connectPromise;

  connectPromise = new Promise((resolve) => {
    try {
      if (!MQTT_CONFIGURED) {
        console.log('MQTT demo mode - connection skipped');
        resolve(null);
        return;
      }

      if (client && client.connected) {
        resolve(client);
        return;
      }

      const brokerUrl = `wss://${MQTT_BROKER}:${MQTT_PORT}/mqtt`;

      client = mqtt.connect(brokerUrl, {
        username: MQTT_USERNAME,
        password: MQTT_PASSWORD,
        clientId: `solvere-web-${Date.now()}`,
        reconnectPeriod: 5000,
        keepalive: 60,
      });

      client.on('connect', () => {
        console.log('MQTT connected');
        // Only subscribe to calibration/response here; data and status are subscribed
        // via subscribeTopic() so the callback is always registered before the
        // retained message arrives (avoids retained-message race condition).
        client.subscribe('solvere/calibration/response');
        resolve(client);
      });

      client.on('message', (topic, message) => {
        try {
          const payload = JSON.parse(message.toString());

          // Handle calibration responses
          if (topic === 'solvere/calibration/response') {
            const requestId = payload.request_id;
            if (calibrationRequests.has(requestId)) {
              const { resolve: resolveRequest } = calibrationRequests.get(requestId);
              clearTimeout(calibrationRequests.get(requestId).timeoutId);
              calibrationRequests.delete(requestId);
              resolveRequest(payload);
            }

            const saveRequestId = payload.request_id;
            if (saveRequestId && calibrationSaveRequests.has(saveRequestId)) {
              const request = calibrationSaveRequests.get(saveRequestId);
              clearTimeout(request.timeoutId);
              calibrationSaveRequests.delete(saveRequestId);

              if (payload.status === 'saved' || payload.status === 'buffered') {
                request.resolve(payload);
              } else {
                request.reject(new Error(payload.message || 'ESP32 rejected calibration'));
              }
            }
          }

          // Handle topic subscribers
          if (topicSubscribers.has(topic)) {
            topicSubscribers.get(topic).forEach((callback) => callback(payload));
          }
        } catch (error) {
          console.error('Error parsing MQTT message:', error);
        }
      });

      client.on('error', (error) => {
        console.error('MQTT connection error:', error);
        console.log('Falling back to Supabase real-time');
        connectPromise = null;
        resolve(null);
      });

      client.on('close', () => {
        console.log('MQTT disconnected');
        connectPromise = null;
      });

      setTimeout(() => {
        if (!client || !client.connected) {
          console.warn('MQTT connection timeout');
          connectPromise = null;
          resolve(null);
        }
      }, 10000);
    } catch (error) {
      console.error('MQTT setup error:', error);
      resolve(null);
    }
  });
};

export const getMQTTClient = () => client;

export const subscribeTopic = (topic, callback) => {
  if (!client) return () => {};

  if (!topicSubscribers.has(topic)) {
    topicSubscribers.set(topic, []);
    client.subscribe(topic, (err) => {
      if (err) console.error(`Failed to subscribe to ${topic}:`, err);
    });
  }
  topicSubscribers.get(topic).push(callback);

  return () => {
    const subscribers = topicSubscribers.get(topic);
    if (!subscribers) return;

    const nextSubscribers = subscribers.filter((subscriber) => subscriber !== callback);
    if (nextSubscribers.length > 0) {
      topicSubscribers.set(topic, nextSubscribers);
    } else {
      topicSubscribers.delete(topic);
      if (client?.connected) client.unsubscribe(topic);
    }
  };
};

export const publishTopic = (topic, payload) => {
  if (!client) {
    console.error('MQTT client not connected');
    return;
  }
  client.publish(topic, JSON.stringify(payload), { qos: 1 });
};

export const setCalibrationMode = (action, details = {}) => {
  return new Promise((resolve, reject) => {
    if (!client?.connected) {
      reject(new Error('MQTT client not connected'));
      return;
    }

    client.publish(
      'solvere/calibration/mode',
      JSON.stringify({ action, ...details, timestamp: Date.now() }),
      { qos: 1 },
      (error) => error ? reject(error) : resolve()
    );
  });
};

// Request sensor reading via MQTT and wait for response
export const requestSensorReading = (sensor, timeout = 5000) => {
  return new Promise((resolve, reject) => {
    if (!client) {
      reject(new Error('MQTT client not connected'));
      return;
    }

    const requestId = `read-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const timeoutId = setTimeout(() => {
      calibrationRequests.delete(requestId);
      reject(new Error(`Sensor reading timeout for ${sensor}`));
    }, timeout);

    calibrationRequests.set(requestId, {
      resolve,
      reject,
      timeoutId,
    });

    publishTopic('solvere/calibration/request', {
      sensor,
      action: 'read',
      request_id: requestId,
      timestamp: Date.now(),
    });
  });
};

export const saveCalibrationToDevice = (calibration, timeout = 10000) => {
  return new Promise((resolve, reject) => {
    if (!client?.connected) {
      reject(new Error('MQTT client not connected'));
      return;
    }

    const requestId = `cal-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const timeoutId = setTimeout(() => {
      calibrationSaveRequests.delete(requestId);
      reject(new Error('ESP32 calibration confirmation timeout'));
    }, timeout);

    calibrationSaveRequests.set(requestId, { resolve, reject, timeoutId });
    client.publish(
      'solvere/calibration/save',
      JSON.stringify({ ...calibration, request_id: requestId }),
      { qos: 1 },
      (error) => {
        if (!error) return;
        clearTimeout(timeoutId);
        calibrationSaveRequests.delete(requestId);
        reject(error);
      }
    );
  });
};

export const disconnectMQTT = () => {
  if (client) {
    client.end();
    client = null;
    connectPromise = null;
  }
};

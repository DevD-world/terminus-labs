const functions = require('firebase-functions');
const admin = require('firebase-admin');
const axios = require('axios'); // For sending Slack webhooks

// Initialize Firebase Admin only once at the top
admin.initializeApp();

// ----------------------------------------------------------------------
// 1. DAILY SALES NUDGE (Runs exactly at 9:00 AM every day)
// ----------------------------------------------------------------------
exports.dailySalesNudge = functions.pubsub.schedule('0 9 * * *').onRun(async (context) => {
  const db = admin.firestore();
  
  // Fetch all active clients
  const snapshot = await db.collection('clients').where('status', '!=', 'Closed Won').get();
  
  let staleDeals = [];
  
  snapshot.forEach(doc => {
    const client = doc.data();
    
    // Check if the deal is stale
    if (!client.activities || client.activities.length === 0) {
      staleDeals.push(client.name);
    } else {
      const timestamps = client.activities.map(a => new Date(a.timestamp).getTime());
      const maxTime = Math.max(...timestamps);
      const daysSinceLastAction = (new Date().getTime() - maxTime) / (1000 * 60 * 60 * 24);
      
      if (daysSinceLastAction > 7) {
        staleDeals.push(client.name);
      }
    }
  });

  // If there are stale deals, fire off a Slack Webhook or Email
  if (staleDeals.length > 0) {
    const slackMessage = {
      text: `🚨 *Daily Nudge: You have ${staleDeals.length} stale deals sitting in the pipeline!*\n\n` + 
            `Please check up on: ${staleDeals.join(', ')}`
    };

    // Post to Slack (Replace with your actual Slack Webhook URL)
    await axios.post('https://hooks.slack.com/services/YOUR/WEBHOOK/URL', slackMessage);
    console.log("Slack Nudge Sent Successfully!");
  }
  
  return null;
});

// ----------------------------------------------------------------------
// 2. HR SYSTEM WEBHOOK (Triggered by HR software for Onboarding/Termination)
// ----------------------------------------------------------------------
exports.hrSystemWebhook = functions.https.onRequest(async (req, res) => {
  // Basic Security: Ensure the request actually came from your HR system
  const hrSecret = req.headers['x-hr-secret'];
  if (hrSecret !== 'TRMNS_HR_WEBHOOK_99482X_SECURE') {
    return res.status(403).send('Unauthorized HR Access');
  }

  const { action, employeeName, personalEmail, role } = req.body;
  const db = admin.firestore();

  if (action === 'ONBOARDING') {
    // Generate the custom domain email suggestion
    const nameParts = employeeName.toLowerCase().split(' ');
    const suggestedEmail = `${nameParts[0]}.${nameParts[1] || ''}@yourcompany.com`;

    // Push to the Admin Approval Queue in SalesOS
    await db.collection('hr_notifications').add({
      type: 'onboarding',
      employeeName,
      personalEmail,
      suggestedEmail,
      role: role || 'Sales Rep',
      status: 'pending_admin_approval',
      timestamp: new Date().toISOString()
    });
    return res.status(200).send('Onboarding queued for Admin approval.');
  }

  if (action === 'TERMINATION') {
    const { companyEmail } = req.body;
    
    // Instantly lock the employee out of the Firewall
    const empSnapshot = await db.collection('employees').where('email', '==', companyEmail).get();
    
    // Use Promise.all to ensure Firestore finishes updating before sending response
    const updatePromises = [];
    empSnapshot.forEach((doc) => {
      updatePromises.push(db.collection('employees').doc(doc.id).update({ status: 'terminated' }));
    });
    await Promise.all(updatePromises);

    // Notify Admin Dashboard
    await db.collection('hr_notifications').add({
      type: 'termination',
      employeeName,
      companyEmail,
      status: 'action_completed',
      timestamp: new Date().toISOString()
    });
    return res.status(200).send('Access revoked and Admin notified.');
  }

  return res.status(400).send('Invalid action type.');
});

// ----------------------------------------------------------------------
// 3. AI AGENT PROXY (Prevents CORS and hides API Key)
// ----------------------------------------------------------------------
exports.aiProxy = functions.https.onRequest(async (req, res) => {
  // 1. Explicitly allow your development and production origins
  res.set('Access-Control-Allow-Origin', '*'); 
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  // 2. Handle the "Preflight" OPTIONS request
  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  // 3. Your AI Logic
  try {
    const axios = require('axios');
    const response = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-4o-mini',
      messages: req.body.messages,
      response_format: { type: "json_object" }
    }, {
      headers: { 'Authorization': `Bearer ${functions.config().openai.key}` }
    });
    return res.status(200).json(response.data);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
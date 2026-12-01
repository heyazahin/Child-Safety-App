require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Child = require('../models/Child');

mongoose.connect(process.env.MONGO_URI).then(async () => {
  // All children with their linked guardians
  const children = await Child.find({}, 'name linkedGuardianIds');
  console.log('\n=== CHILDREN ===');
  for (const child of children) {
    console.log(`\nChild: ${child.name} (${child._id})`);
    for (const gId of child.linkedGuardianIds || []) {
      const g = await User.findById(gId, 'name email role linkedChildId');
      console.log(`  Guardian: ${g?.email || 'NOT FOUND'} | linkedChildId: ${g?.linkedChildId}`);
    }
  }

  // All guardians
  console.log('\n=== ALL GUARDIANS ===');
  const guardians = await User.find({ role: 'guardian' }, 'name email linkedChildId');
  guardians.forEach(g => {
    console.log(`  ${g.email} | linkedChildId: ${g.linkedChildId || 'none'}`);
  });

  mongoose.disconnect();
}).catch(e => console.error(e.message));

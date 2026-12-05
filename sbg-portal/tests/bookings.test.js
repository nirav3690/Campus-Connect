const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

function futureDay(daysAhead) {
  const istNow = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const date = new Date(`${istNow}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + daysAhead);
  return date.toISOString().slice(0, 10);
}

describe('Shared Venues & Booking Workflows', () => {
  let ctx;
  let adminCookie;
  let musicConvenerCookie;
  let musicDeputyCookie;
  let progConvenerCookie;
  let studentCookie;

  before(async () => {
    ctx = await startTestServer(18206);
    ctx.cli('user-role', 'bookings.admin@dau.ac.in', 'admin');
    ctx.cli('group-role', 'music-club', 'music.lead@dau.ac.in', 'convener');
    ctx.cli('group-role', 'music-club', 'music.dep@dau.ac.in', 'deputy_convener');
    ctx.cli('group-role', 'programming-club', 'prog.lead@dau.ac.in', 'convener');

    adminCookie = (await ctx.signInOtp('bookings.admin@dau.ac.in')).cookie;
    musicConvenerCookie = (await ctx.signInOtp('music.lead@dau.ac.in')).cookie;
    musicDeputyCookie = (await ctx.signInOtp('music.dep@dau.ac.in')).cookie;
    progConvenerCookie = (await ctx.signInOtp('prog.lead@dau.ac.in')).cookie;
    studentCookie = (await ctx.signInOtp('student.viewer@dau.ac.in')).cookie;
  });

  after(async () => {
    await ctx.close();
  });

  test('restricts venue management to admin and hides private fields from student master schedule', async () => {
    const publicVenues = await ctx.api('/api/venues');
    assert.equal(publicVenues.status, 200);
    assert.ok(publicVenues.data.venues.some(v => v.id === 'auditorium'));

    const studentVenueAttempt = await ctx.api('/api/venues', {
      method: 'POST',
      cookie: studentCookie,
      body: { name: 'Studio B', category: 'Indoor', capacity: 30, location: 'SAC', approvalMode: 'Automatic' }
    });
    assert.equal(studentVenueAttempt.status, 403);

    const adminCreate = await ctx.api('/api/venues', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Rehearsal Loft', category: 'Indoor', capacity: 60, location: 'SAC Floor 2', approvalMode: 'Automatic' }
    });
    assert.equal(adminCreate.status, 201);
    assert.equal(adminCreate.data.venue.approvalMode, 'Automatic');

    // Students cannot read mine/queue or submit bookings
    assert.equal((await ctx.api('/api/bookings?scope=mine', { cookie: studentCookie })).status, 403);
    assert.equal((await ctx.api('/api/bookings?scope=queue', { cookie: studentCookie })).status, 403);
    assert.equal((await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: studentCookie,
      body: { groupId: 'music-club', name: 'No', description: 'No', audience: 'Closed club', mode: 'daily', date: futureDay(3), startTime: '10:00', endTime: '11:00', attendees: 10, venues: ['student-activity-room'] }
    })).status, 403);
  });

  test('enforces notice windows, capacity, overlap detection (daily/continuous), auto/manual approval, and partial review', async () => {
    // Notice window check: Open for all requires 20 days
    const tooSoon = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: {
        groupId: 'music-club',
        name: 'Too Soon Concert',
        description: 'Violates 20-day window.',
        audience: 'Open for all',
        mode: 'daily',
        date: futureDay(5),
        startTime: '17:00',
        endTime: '19:00',
        attendees: 30,
        venues: ['student-activity-room']
      }
    });
    assert.equal(tooSoon.status, 422);

    // Capacity check: Student Activity Room has capacity 40
    const overCapacity = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: {
        groupId: 'music-club',
        name: 'Over Capacity',
        description: 'Exceeds 40.',
        audience: 'Closed club',
        mode: 'daily',
        date: futureDay(5),
        startTime: '17:00',
        endTime: '19:00',
        attendees: 100,
        venues: ['student-activity-room']
      }
    });
    assert.equal(overCapacity.status, 422);

    // Automatic approval venue (Student Activity Room) -> Approved immediately
    const dayA = futureDay(6);
    const autoBooking = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: musicDeputyCookie,
      body: {
        groupId: 'music-club',
        name: 'Acoustic Practice',
        description: 'Internal acoustic practice.',
        audience: 'Closed club',
        mode: 'daily',
        date: dayA,
        through: futureDay(7),
        startTime: '16:00',
        endTime: '18:00',
        attendees: 25,
        permissionUrl: 'https://example.org/perm.pdf',
        venues: ['student-activity-room']
      }
    });
    assert.equal(autoBooking.status, 201);
    assert.equal(autoBooking.data.booking.status, 'Approved');

    // Touching endpoint (18:00-20:00) on same venue succeeds
    const touchingBooking = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: progConvenerCookie,
      body: {
        groupId: 'programming-club',
        name: 'CP Meetup',
        description: 'Evening session.',
        audience: 'Closed club',
        mode: 'daily',
        date: dayA,
        startTime: '18:00',
        endTime: '20:00',
        attendees: 20,
        venues: ['student-activity-room']
      }
    });
    assert.equal(touchingBooking.status, 201);
    assert.equal(touchingBooking.data.booking.status, 'Approved');

    // Overlapping time (17:00-19:00) on Student Activity Room is rejected with 409
    const overlap = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: progConvenerCookie,
      body: {
        groupId: 'programming-club',
        name: 'Overlap Session',
        description: 'Conflicts with Acoustic Practice.',
        audience: 'Closed club',
        mode: 'daily',
        date: dayA,
        startTime: '17:00',
        endTime: '19:00',
        attendees: 15,
        venues: ['student-activity-room']
      }
    });
    assert.equal(overlap.status, 409);

    // Master schedule visible to student, without permissionUrl or reviewNote
    const schedule = await ctx.api(`/api/bookings?scope=schedule&month=${dayA.slice(0, 7)}`, { cookie: studentCookie });
    assert.equal(schedule.status, 200);
    const publicItem = schedule.data.bookings.find(b => b.id === autoBooking.data.booking.id);
    assert.ok(publicItem);
    assert.equal(publicItem.permissionUrl, undefined);
    assert.equal(publicItem.reviewNote, undefined);

    // Reducing venue capacity below an approved booking is blocked with 409
    const sar = (await ctx.api('/api/venues')).data.venues.find(v => v.id === 'student-activity-room');
    const shrinkRes = await ctx.api(`/api/venues/${sar.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { version: sar.version, capacity: 10 }
    });
    assert.equal(shrinkRes.status, 409);

    // Manual approval + partial venue approval
    const manualDate = futureDay(22);
    const multiVenueReq = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: {
        groupId: 'music-club',
        name: 'Annual Concert',
        description: 'Main showcase.',
        audience: 'Open for all',
        mode: 'continuous',
        date: manualDate,
        through: futureDay(23),
        startTime: '10:00',
        endTime: '21:00',
        attendees: 250,
        venues: ['auditorium', 'seminar-hall']
      }
    });
    assert.equal(multiVenueReq.status, 201);
    assert.equal(multiVenueReq.data.booking.status, 'Pending');

    // Cross-group tenant cannot edit or cancel another club's booking
    assert.equal((await ctx.api(`/api/bookings/${multiVenueReq.data.booking.id}`, {
      method: 'PATCH',
      cookie: progConvenerCookie,
      body: { version: multiVenueReq.data.booking.version, name: 'Hijacked' }
    })).status, 403);

    // Admin approves only Auditorium (partial approval)
    const partialApprove = await ctx.api(`/api/bookings/${multiVenueReq.data.booking.id}/review`, {
      method: 'POST',
      cookie: adminCookie,
      body: {
        action: 'Approved',
        version: multiVenueReq.data.booking.version,
        approvedVenues: ['auditorium'],
        note: 'Auditorium suffices.'
      }
    });
    assert.equal(partialApprove.status, 200);
    assert.equal(partialApprove.data.booking.status, 'Approved');
    assert.deepEqual(partialApprove.data.booking.venues, ['auditorium']);
    assert.deepEqual(partialApprove.data.booking.requestedVenues, ['auditorium', 'seminar-hall']);

    // Club convener can cancel their approved booking
    const cancelRes = await ctx.api(`/api/bookings/${partialApprove.data.booking.id}/review`, {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: { action: 'Cancelled', version: partialApprove.data.booking.version }
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.booking.status, 'Cancelled');

    // Co-curricular 14-day window + pending edit + stale version + rejection + continuous interior-day overlap
    const coTooSoon = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: {
        groupId: 'music-club',
        name: 'Workshop Soon',
        description: 'Needs 14 days.',
        audience: 'Co-curricular',
        mode: 'daily',
        date: futureDay(10),
        startTime: '10:00',
        endTime: '12:00',
        attendees: 50,
        venues: ['seminar-hall']
      }
    });
    assert.equal(coTooSoon.status, 422);

    const pendingReq = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: {
        groupId: 'music-club',
        name: 'Multi-day Festival Setup',
        description: 'Continuous 3-day booking.',
        audience: 'Co-curricular',
        mode: 'continuous',
        date: futureDay(25),
        through: futureDay(27),
        startTime: '09:00',
        endTime: '18:00',
        attendees: 60,
        venues: ['seminar-hall']
      }
    });
    assert.equal(pendingReq.status, 201);
    const pendingBooking = pendingReq.data.booking;

    // Stale edit returns 409
    assert.equal((await ctx.api(`/api/bookings/${pendingBooking.id}`, {
      method: 'PATCH',
      cookie: musicConvenerCookie,
      body: { version: 99, name: 'Stale' }
    })).status, 409);

    // Valid pending edit updates name and increments version
    const edited = await ctx.api(`/api/bookings/${pendingBooking.id}`, {
      method: 'PATCH',
      cookie: musicConvenerCookie,
      body: { version: pendingBooking.version, name: 'Multi-day Festival Setup v2' }
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.booking.name, 'Multi-day Festival Setup v2');

    // Admin approves continuous 3-day booking -> blocks interior day (day 26)
    const approvedCont = await ctx.api(`/api/bookings/${edited.data.booking.id}/review`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'Approved', version: edited.data.booking.version }
    });
    assert.equal(approvedCont.status, 200);

    const middleDayOverlap = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: progConvenerCookie,
      body: {
        groupId: 'programming-club',
        name: 'Middle Day Clash',
        description: 'Clashes on interior day 26.',
        audience: 'Closed club',
        mode: 'daily',
        date: futureDay(26),
        startTime: '14:00',
        endTime: '16:00',
        attendees: 20,
        venues: ['seminar-hall']
      }
    });
    assert.equal(middleDayOverlap.status, 409);

    // Reject workflow with review note
    const toReject = await ctx.api('/api/bookings', {
      method: 'POST',
      cookie: progConvenerCookie,
      body: {
        groupId: 'programming-club',
        name: 'Late Auditorium Hold',
        description: 'Needs manual review.',
        audience: 'Co-curricular',
        mode: 'daily',
        date: futureDay(30),
        startTime: '18:00',
        endTime: '20:00',
        attendees: 100,
        venues: ['auditorium']
      }
    });
    assert.equal(toReject.status, 201);
    const rejected = await ctx.api(`/api/bookings/${toReject.data.booking.id}/review`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'Rejected', version: toReject.data.booking.version, note: 'Maintenance scheduled.' }
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.booking.status, 'Rejected');
    assert.equal(rejected.data.booking.reviewNote, 'Maintenance scheduled.');
  });
});

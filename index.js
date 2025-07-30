require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const admin = require("firebase-admin");

const app = express();
const port = process.env.PORT || 3000;

// Middlewares
app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.hzwvase.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;
// firebase admin
const decoded = Buffer.from(process.env.Firebase_Service_key, 'base64').toString('utf-8');
const serviceAccount = JSON.parse(decoded);


admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
});

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});

async function run() {
    try {
        // Connect the client to the server	(optional starting in v4.7)
        // await client.connect();

        // collections
        const db = client.db('bloodPoint');
        const usersCollection = db.collection('users');
        const donationRequestsCollection = db.collection('donationRequests');
        const blogsCollection = db.collection("blogs");



        // custom middlewar
        const verifyFBToken = async (req, res, next) => {
            const authorization = req.headers.authorization
            if (!authorization || !authorization.startsWith('Bearer ')) {
                return res.status(401).send({ success: false, message: 'Unauthorized' });
            }
            const token = authorization.split(' ')[1];
            try {
                // verify token
                const decodedUser = await admin.auth().verifyIdToken(token)
                req.user = decodedUser; // attach to request
                next();

            } catch (error) {
                return res.status(403).send({ success: false, message: 'Forbidden', error: error.message });
            }
        }



        // ✅ POST API to add user
        app.post('/users', async (req, res) => {
            try {
                const userData = req.body;
                const result = await usersCollection.insertOne(userData);
                res.status(201).send({
                    success: true,
                    message: 'User added successfully',
                    insertedId: result.insertedId,
                });
            } catch (error) {
                console.error('Error inserting user:', error);
                res.status(500).send({
                    success: false,
                    message: 'Failed to add user',
                });
            }
        });

        // ✅ GET API to get a user by email
        app.get('/users', verifyFBToken, async (req, res) => {
            try {
                const email = req.query.email;
                if (!email) {
                    return res.status(400).send({
                        success: false,
                        message: 'Email query parameter is required',
                    });
                }
                const user = await usersCollection.findOne({ email });
                if (!user) {
                    return res.status(404).send({
                        success: false,
                        message: 'User not found',
                    });
                }
                res.send({
                    success: true,
                    data: user,
                });
            } catch (error) {
                console.error('Error getting user:', error);
                res.status(500).send({
                    success: false,
                    message: 'Failed to fetch user',
                });
            }
        });

        // ✅ PUT API to update user data by email
        app.put('/users', async (req, res) => {
            try {
                const email = req.query.email;
                const updatedData = req.body;
                if (!email) {
                    return res.status(400).send({
                        success: false,
                        message: 'Email query parameter is required',
                    });
                }
                // Remove _id before updating
                if ('_id' in updatedData) {
                    delete updatedData._id;
                }

                const filter = { email };
                const updateDoc = {
                    $set: updatedData,
                };

                const result = await usersCollection.updateOne(filter, updateDoc);

                if (result.matchedCount === 0) {
                    return res.status(404).send({
                        success: false,
                        message: 'User not found',
                    });
                }
                res.send(result)
            } catch (error) {
                console.error('Error updating user:', error);
                res.status(500).send({
                    success: false,
                    message: 'Failed to update user',
                });
            }
        });


        // Blogs related api
        // post blogs and save to database
        app.post("/content/blogs", async (req, res) => {
            try {
                const { title, thumbnailUrl, content } = req.body;
                console.log(req.body)

                if (!title || !thumbnailUrl || !content) {
                    return res.status(400).json({ error: "Missing blog fields" });
                }
                const newBlog = {
                    title,
                    thumbnailUrl,
                    content,
                    status: "draft", // default status
                    createdAt: new Date(),
                };
                const result = await blogsCollection.insertOne(newBlog);

                res.status(201).json({
                    success: true,
                    insertedId: result.insertedId,
                    result
                });
            } catch (err) {
                console.error("Error creating blog:", err);
                res.status(500).json({ error: "Failed to create blog" });
            }
        });

        // get blogs api
        app.get('/content/blogs', async (req, res) => {
            try {
                const { status } = req.query;

                const query = {};
                if (status && status !== 'all') {
                    query.status = status; // Filter by status (e.g. 'draft' or 'published')
                }

                const blogs = await blogsCollection.find(query).toArray();
                res.send(blogs);
            } catch (error) {
                console.error('Error fetching blogs:', error);
                res.status(500).send({ message: 'Internal Server Error' });
            }
        });

        app.get('/content/published-blogs', async (req, res) => {
            try {
                const { status } = req.query;

                if (!status) {
                    return res.status(400).json({ error: "status is required" });
                }

                const blogs = await blogsCollection.find({ status }).toArray();
                res.send(blogs);
            } catch (error) {
                console.error('Error fetching blogs:', error);
                res.status(500).send({ message: 'Internal Server Error' });
            }
        });

        // get single blogs
        app.get('/content/blogs/:id', async (req, res) => {
            try {
                const blogId = req.params.id;

                if (!ObjectId.isValid(blogId)) {
                    return res.status(400).json({ message: 'Invalid blog ID' });
                }

                const blog = await blogsCollection.findOne({ _id: new ObjectId(blogId) });

                if (!blog) {
                    return res.status(404).json({ message: 'Blog not found' });
                }

                res.send(blog);
            } catch (error) {
                console.error('Error fetching blog details:', error);
                res.status(500).json({ message: 'Internal Server Error' });
            }
        });


        // delete blog from database
        app.delete("/content/blogs/:id", async (req, res) => {
            const blogId = req.params.id;

            try {
                const result = await blogsCollection.deleteOne({ _id: new ObjectId(blogId) });

                if (result.deletedCount === 1) {
                    res.status(200).send({ success: true, message: "Blog deleted successfully" });
                } else {
                    res.status(404).send({ success: false, message: "Blog not found" });
                }
            } catch (error) {
                console.error("Error deleting blog:", error);
                res.status(500).send({ success: false, message: "Internal server error" });
            }
        });

        // publish or unpublish blogs
        // Route: PATCH /content/blogs/:id/status
        app.patch("/content/blogs/:id/status", async (req, res) => {
            const { id } = req.params;
            const { status } = req.body;

            try {
                const result = await blogsCollection.updateOne(
                    { _id: new ObjectId(id) },
                    { $set: { status } }
                );

                if (result.modifiedCount > 0) {
                    res.send({ success: true, message: "Status updated successfully" });
                } else {
                    res.status(404).json({ success: false, message: "Blog not found or already in desired status" });
                }
            } catch (err) {
                console.error("Error updating blog status:", err);
                res.status(500).json({ success: false, message: "Internal Server Error" });
            }
        });





        // Donation Request related api

        // ✅ POST API to submit a donation request
        app.post('/donation-requests', async (req, res) => {
            try {
                const requestData = req.body;
                // Optional: set default values like createdAt or status
                requestData.createdAt = new Date(); // server-side timestamp
                requestData.status = 'pending';

                const result = await donationRequestsCollection.insertOne(requestData);

                if (result.insertedId) {
                    res.status(201).send({
                        success: true,
                        message: 'Donation request submitted successfully',
                        insertedId: result.insertedId,
                    });
                } else {
                    res.status(400).send({
                        success: false,
                        message: 'Failed to submit donation request',
                    });
                }

            } catch (error) {
                console.error('Error creating donation request:', error);
                res.status(500).send({
                    success: false,
                    message: 'Server error while submitting request',
                });
            }
        });

        // get donation requests data
        app.get('/donation-requests', verifyFBToken, async (req, res) => {
            try {
                const { email, limit, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
                const query = {};
                if (email) {
                    query.requesterEmail = email;
                }

                const sortOption = {};
                sortOption[sortBy] = sortOrder === 'asc' ? 1 : -1;

                let cursor = donationRequestsCollection.find(query).sort(sortOption);

                if (limit) {
                    cursor = cursor.limit(parseInt(limit));
                }

                const results = await cursor.toArray();
                res.send(results);
            } catch (err) {
                console.error('Error fetching donation requests:', err);
                res.status(500).send({ message: 'Internal Server Error' });
            }
        });
        // pending request
        app.get('/all-donation-requests', async (req, res) => {
            try {
                const status = req.query.status;
                const query = {};

                if (status) {
                    query.status = status; // e.g., "pending", "inprogress", "done", "canceled"
                }

                const donationRequests = await donationRequestsCollection
                    .find(query)
                    .sort({ createdAt: -1 })
                    .toArray();

                res.send(donationRequests);
            } catch (error) {
                console.error("Error fetching donation requests:", error);
                res.status(500).send({ message: "Internal Server Error" });
            }
        });

        // GET single donation request by ID
        app.get('/donation-requests/:id', async (req, res) => {
            try {
                const id = req.params.id;
                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({ message: "Invalid donation request ID" });
                }
                const query = { _id: new ObjectId(id) };

                const result = await donationRequestsCollection.findOne(query);

                if (!result) {
                    return res.status(404).send({ success: false, message: 'Donation request not found' });
                }

                res.send({ success: true, data: result });
            } catch (error) {
                console.error('Error fetching donation request by ID:', error);
                res.status(500).send({ success: false, message: 'Internal server error' });
            }
        });


        // delete donation request

        app.delete('/donation-requests/:id', async (req, res) => {
            try {
                const id = req.params.id;
                const query = { _id: new ObjectId(id) }
                const result = await donationRequestsCollection.deleteOne(query);

                if (result.deletedCount === 0) {
                    return res.status(404).json({ message: 'Donation request not found' });
                }

                res.send(result)
            } catch (error) {
                console.error('Error deleting donation request:', error);
                res.status(500).json({ message: 'Internal server error' });
            }
        });

        // update donation request form
        app.patch('/donation-requests/:id', async (req, res) => {
            try {
                const id = req.params.id;
                const updatedData = { ...req.body };

                // Remove _id if it exists in the update payload
                delete updatedData._id;

                const result = await donationRequestsCollection.updateOne(
                    { _id: new ObjectId(id) },
                    { $set: updatedData }
                );

                if (result.modifiedCount > 0) {
                    res.send({ success: true, message: 'Donation request updated successfully',result });
                } else {
                    res.status(404).send({ success: false, message: 'No matching donation request found' });
                }
            } catch (error) {
                console.error('Error updating donation request:', error);
                res.status(500).send({ success: false, message: 'Internal server error' });
            }
        });


        // update donation status and add donor info
        // PATCH /donation-requests/status/:id
        app.patch("/donation-requests/status/:id", async (req, res) => {
            try {
                const { id } = req.params;
                const { status, donorInfo } = req.body;
                const updateFields = {
                    status: status,
                };

                // Only add donor fields if donorInfo is provided
                if (donorInfo) {
                    if (donorInfo.name) updateFields.donorName = donorInfo.name;
                    if (donorInfo.email) updateFields.donorEmail = donorInfo.email;
                    if (donorInfo.donorPhone) updateFields.donorPhone = donorInfo.donorPhone;
                }

                const result = await donationRequestsCollection.updateOne(
                    { _id: new ObjectId(id) },
                    { $set: updateFields }
                );

                if (result.modifiedCount > 0) {
                    res.send({ success: true, message: "Donation status updated successfully.", result });
                } else {
                    res.status(404).send({ success: false, message: "Donation request not found or already updated." });
                }
            } catch (error) {
                console.error("Error updating donation status:", error);
                res.status(500).send({ success: false, message: "Failed to update donation status." });
            }
        });



        // search donors api
        // GET /donors/search
        app.get('/donors/search', async (req, res) => {
            try {
                const { bloodGroup, district, upazila } = req.query;
                const query = { role: 'donor' };
                if (bloodGroup) query.bloodGroup = bloodGroup;
                if (district) query.districtId = district;
                if (upazila) query.upazila = upazila;

                const donors = await usersCollection.find(query).toArray();
                res.send(donors);
            } catch (error) {
                console.error(error);
                res.status(500).send({ message: 'Server error' });
            }
        });


        // role based route
        // get user's role
        app.get('/users/role/:email', async (req, res) => {
            const email = req.params.email;

            if (!email) {
                return res.status(400).send({ message: 'Email is required' });
            }
            try {
                const user = await usersCollection.findOne({ email });

                if (!user) {
                    return res.status(404).send({ message: 'User not found' });
                }

                res.send({ role: user.role || 'donor' }); // Default role fallback
            } catch (error) {
                console.error('Error fetching user role:', error);
                res.status(500).send({ message: 'Server error' });
            }
        });
        // update user's role api
        app.patch('/users/:id/role', async (req, res) => {
            try {
                const id = req.params.id;
                const { role } = req.body;

                if (!role) {
                    return res.status(400).send({
                        success: false,
                        message: 'Role is required',
                    });
                }

                const result = await usersCollection.updateOne(
                    { _id: new ObjectId(id) },
                    { $set: { role } }
                );

                if (result.modifiedCount === 0) {
                    return res.status(404).send({
                        success: false,
                        message: 'User not found or role already set',
                    });
                }

                res.send({
                    success: true,
                    message: 'User role updated successfully',
                });
            } catch (error) {
                console.error('Error updating user role:', error);
                res.status(500).send({
                    success: false,
                    message: 'Failed to update user role',
                });
            }
        });



        // get all users and also filter by status
        app.get('/all-users', verifyFBToken, async (req, res) => {
            try {
                const { status, page = 1, limit = 10 } = req.query;
                const query = {};

                if (status === 'active' || status === 'blocked') {
                    query.status = status;
                }

                const skip = (parseInt(page) - 1) * parseInt(limit);
                const users = await usersCollection
                    .find(query)
                    .skip(skip)
                    .limit(parseInt(limit))
                    .toArray();

                const total = await usersCollection.countDocuments(query);

                res.send({
                    success: true,
                    data: users,
                    total
                });
            } catch (error) {
                console.error('Error fetching users:', error);
                res.status(500).send({
                    success: false,
                    message: 'Internal server error'
                });
            }
        });

        // data count api for admin dashborad
        // Count all donors
        app.get('/users/count/donor', async (req, res) => {
            try {
                const count = await usersCollection.countDocuments({ role: "donor" });
                res.send({ count });
            } catch (err) {
                console.error("Error counting donors:", err);
                res.status(500).send({ message: "Internal server error" });
            }
        });

        // update user's status
        app.patch('/users/:id/status', async (req, res) => {
            try {
                const userId = req.params.id;
                const { status } = req.body;

                if (!status || (status !== 'active' && status !== 'blocked')) {
                    return res.status(400).send({
                        success: false,
                        message: 'Valid status ("active" or "blocked") is required',
                    });
                }

                const result = await usersCollection.updateOne(
                    { _id: new ObjectId(userId) },
                    { $set: { status } }
                );

                if (result.modifiedCount === 0) {
                    return res.status(404).send({
                        success: false,
                        message: 'User not found or status not changed',
                    });
                }

                res.send({
                    success: true,
                    message: `User status updated to ${status}`,
                });
            } catch (error) {
                console.error('Error updating user status:', error);
                res.status(500).send({
                    success: false,
                    message: 'Internal server error',
                });
            }
        });


        // GET total count of donation requests
        app.get("/count-donation-requests", async (req, res) => {
            try {
                const count = await donationRequestsCollection.countDocuments();
                res.send({ count });
            } catch (err) {
                console.error("Error fetching donation request count:", err);
                res.status(500).send({ message: "Internal server error" });
            }
        });



        // Send a ping to confirm a successful connection
        // await client.db("admin").command({ ping: 1 });
        console.log("Pinged your deployment. You successfully connected to MongoDB!");
    } finally {
        // Ensures that the client will close when you finish/error
        // await client.close();
    }
}
run().catch(console.dir);


// Sample route
app.get('/', (req, res) => {
    res.send('BloodPoint server is running!');
});

app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});

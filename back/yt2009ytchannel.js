// Channel pages: try yt2009 first, build from the official YouTube Data API if that fails
const {api, clean, ago} = require("./yt2009ytplayer")
const languages = require("./language_data/language_engine")

function clock(iso) {
    let t = String(iso).match(/(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/) || []
    let h = +t[1] || 0, m = +t[2] || 0, s = String(+t[3] || 0).padStart(2, "0")
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`
}

// which channel does /channel/UC.., /@name, /user/name or /c/name mean?
function lookup(path) {
    let parts = decodeURIComponent(path).split("/").filter(Boolean)
    if(parts[0] == "channel") return {"id": parts[1]};
    if(parts[0] == "user") return {"forUsername": parts[1]};
    if(parts[0] == "c") return {"forHandle": parts[1]};
    return {"forHandle": parts[0]}
}

async function channelData(path) {
    let query = Object.assign({"part": "snippet,statistics,contentDetails"}, lookup(path))
    let channel = (await api("channels", query))[0]
    if(!channel) return null;
    let uploads = await api("playlistItems", {
        "part": "contentDetails", "maxResults": "20",
        "playlistId": channel.contentDetails.relatedPlaylists.uploads
    })
    let videos = uploads.length ? await api("videos", {
        "part": "snippet,statistics,contentDetails",
        "id": uploads.map(u => u.contentDetails.videoId).join(",")
    }) : []
    let name = clean(channel.snippet.title)
    return {
        "placeholder": true,
        "name": name,
        "id": channel.id,
        "url": "https://www.youtube.com/channel/" + channel.id,
        "handle": clean(channel.snippet.customUrl || ""),
        "avatar": channel.snippet.thumbnails.default.url,
        "properties": {
            "name": name,
            "description": clean(channel.snippet.description).split("\n").join("<br>"),
            "subscribers": Number(channel.statistics.subscriberCount || 0).toLocaleString("en-US")
        },
        "videos": videos.map(v => ({
            "id": v.id,
            "thumbnail": "http://i.ytimg.com/vi/" + v.id + "/default.jpg",
            "title": clean(v.snippet.title),
            "views": Number(v.statistics.viewCount || 0).toLocaleString("en-US") + " views",
            "upload": ago(v.snippet.publishedAt),
            "length": clock(v.contentDetails.duration),
            "authorName": name
        }))
    }
}

module.exports = {
    "serve": function(channels, req, res, flags) {
        let settled = false
        let original = null
        async function fallback() {
            if(settled) return;
            settled = true
            clearTimeout(timer)
            try {
                let data = await channelData(req.path)
                if(data) {
                    channels.applyHTML(data, flags, (html) => {
                        res.send(languages.apply_lang_to_code(html, req))
                    }, req, false)
                    return;
                }
            } catch(error) {
                console.log("[ytchannel]", error.stack)
            }
            if(original) {res.redirect(original)}
            else {res.status(502).send("[yt2009] channel unavailable")}
        }
        let timer = setTimeout(fallback, 10000)
        let proxy = Object.create(res)
        proxy.send = (body) => {
            if(String(body).startsWith("[yt2009] channel not found")) return fallback();
            if(settled) return;
            settled = true
            clearTimeout(timer)
            res.send(body)
        }
        proxy.redirect = (url) => {
            // yt2009 redirects home when it couldn't load the channel
            if(String(url).includes("ytsession=")) {
                original = url
                return fallback()
            }
            if(settled) return;
            settled = true
            clearTimeout(timer)
            res.redirect(url)
        }
        channels.main(req, proxy, flags)
    }
}

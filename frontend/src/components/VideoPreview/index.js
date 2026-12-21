import React, { useEffect, useState } from "react";
import { Button } from "@material-ui/core";
import GetAppIcon from "@material-ui/icons/GetApp";
import { fetchMediaBlobUrl } from "../../utils/mediaUrl";
import { downloadResource } from "../../utils";

const VideoPreview = ({ url, className }) => {
  const [sourceUrl, setSourceUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl = "";
    setFailed(false);
    if (!url) return undefined;
    fetchMediaBlobUrl(url)
      .then(nextUrl => {
        objectUrl = nextUrl;
        setSourceUrl(nextUrl);
      })
      .catch(() => setFailed(true));
    return () => objectUrl && window.URL.revokeObjectURL(objectUrl);
  }, [url]);

  if (failed) {
    return (
      <Button
        startIcon={<GetAppIcon />}
        variant="outlined"
        onClick={() => downloadResource(url)}
      >
        Abrir vídeo
      </Button>
    );
  }

  if (!sourceUrl) return null;
  return (
    <video
      className={className}
      src={sourceUrl}
      controls
      preload="metadata"
      onError={() => setFailed(true)}
    />
  );
};

export default VideoPreview;

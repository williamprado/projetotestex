import React from "react";

import { grey } from "@material-ui/core/colors";
import WhatsAppIcon from "@material-ui/icons/WhatsApp";
import InstagramIcon from "@material-ui/icons/Instagram";
import FacebookIcon from "@material-ui/icons/Facebook";
import EmailIcon from "@material-ui/icons/Email";
import MusicNoteIcon from "@material-ui/icons/MusicNote";
import SupportIcon from "@material-ui/icons/HeadsetMic";

const CONNECTION_COLORS = {
	whatsapp: "#25D366",
	instagram: "#E4405F",
	facebook: "#1877F2",
	tiktok: "#111827",
	email: "#2E7D32",
	support: "#065183",
};

const ConnectionIcon = ({ connectionType, size = 18 }) => {
	const color = CONNECTION_COLORS[connectionType] || grey[500];
	const iconStyle = { color, fontSize: size, verticalAlign: "middle", display: "inline-flex", alignItems: "center" };

	return (
		<React.Fragment>
			{connectionType === "whatsapp" && <WhatsAppIcon style={iconStyle} />}
			{connectionType === "instagram" && <InstagramIcon style={iconStyle} />}
			{connectionType === "facebook" && <FacebookIcon style={iconStyle} />}
			{connectionType === "tiktok" && <MusicNoteIcon style={iconStyle} />}
			{connectionType === "email" && <EmailIcon style={iconStyle} />}
			{connectionType === "support" && <SupportIcon style={iconStyle} />}
		</React.Fragment>
	);
};

export default ConnectionIcon;
